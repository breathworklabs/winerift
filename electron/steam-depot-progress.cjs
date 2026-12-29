const fs = require('node:fs/promises');
const path = require('node:path');

// SteamKit ContentManifestMetadata. Skip the file list (which can be huge) and
// read just the small, unsigned integer metadata section for this exact depot.
async function manifestBytes(target, depot, manifest) {
  if (!/^[1-9]\d{0,9}$/.test(String(depot)) || !/^[1-9]\d{0,19}$/.test(manifest)) return;
  const file = path.join(target, '.DepotDownloader', depot + '_' + manifest + '.manifest');
  if ((await fs.realpath(file)) !== file || !(await fs.lstat(file)).isFile()) return;
  const handle = await fs.open(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  );
  try {
    const header = Buffer.alloc(8);
    if ((await handle.read(header, 0, 8, 0)).bytesRead !== 8 || header.readUInt32LE(0) !== 0x71f617d0) return;
    const offset = 8 + header.readUInt32LE(4);
    if ((await handle.read(header, 0, 8, offset)).bytesRead !== 8 || header.readUInt32LE(0) !== 0x1f4812be)
      return;
    const size = header.readUInt32LE(4);
    if (size < 6 || size > 4096) return;
    const data = Buffer.alloc(size);
    if ((await handle.read(data, 0, size, offset + 8)).bytesRead !== size) return;
    let pos = 0;
    function integer() {
      let n = 0n;
      for (let i = 0; i < 10 && pos < size; i++) {
        const byte = data[pos++];
        n |= BigInt(byte & 127) << BigInt(i * 7);
        if (!(byte & 128)) return n;
      }
      throw Error('Invalid manifest metadata');
    }
    const fields = new Map();
    while (pos < size) {
      const tag = Number(integer());
      if (!Number.isSafeInteger(tag) || tag < 8 || tag % 8 !== 0) return;
      fields.set(tag / 8, integer());
    }
    if (fields.get(1) !== BigInt(depot) || fields.get(2) !== BigInt(manifest)) return;
    const bytes = Number(fields.get(5));
    if (Number.isSafeInteger(bytes) && bytes >= 0) return bytes;
  } finally {
    await handle.close();
  }
}

// A short rolling window keeps ETA stable. Suppress stale speed on stalls and
// never turn verified, previously downloaded files into instant transfer speed.
function rollingRate() {
  const points = [];
  return (bytes, now) => {
    if (!Number.isFinite(bytes)) return;
    const last = points.at(-1);
    if (last && (bytes < last.bytes || now < last.now || now - last.now > 5000)) points.length = 0;
    if (points.length && now - points.at(-1).now < 240) return points.at(-1).speed;
    while (points.length && now - points[0].now > 6000) points.shift();
    const first = points[0];
    const active = last && bytes === last.bytes ? last.active : now;
    const speed =
      first && now - first.now >= 1000 && now - active < 2500
        ? Math.round(((bytes - first.bytes) * 1000) / (now - first.now)) || undefined
        : undefined;
    points.push({ now, bytes, speed, active });
    return speed;
  };
}

function measurements(received, total, speed) {
  return {
    received,
    total,
    speed,
    eta: speed && total > received ? Math.ceil((total - received) / speed) : undefined,
  };
}

async function writes(pid) {
  const io = await fs.readFile('/proc/' + pid + '/io', 'utf8');
  const value = Number(io.match(/^write_bytes:\s*(\d+)$/m)?.[1]);
  if (Number.isSafeInteger(value)) return value;
}

// DepotDownloader emits a percentage per completed file, separately for
// each depot. On Linux it emits no chunk progress. Sample just our child
// between those events instead of walking the whole game folder on a timer.
function depotProgress({
  target,
  pid,
  report,
  readSize = manifestBytes,
  readWrites = writes,
  now = () => performance.now(),
}) {
  const sizes = new Map();
  let current,
    closed = false;
  const rate = rollingRate();
  function manifest(id, gid) {
    if (current || closed || sizes.has(id) || sizes.size >= 4096) return;
    sizes.set(id, undefined);
    readSize(target, id, gid)
      .then((bytes) => {
        if (closed || !Number.isSafeInteger(bytes) || bytes < 0) return;
        sizes.set(id, bytes);
        if (current) {
          layout();
          publish();
        }
      })
      .catch(() => {}); // Missing or unfamiliar metadata only reduces detail.
  }

  // Build weights once per depot, not for every filename the tool prints.
  function layout() {
    const index = Array.from(sizes.keys()).indexOf(current.id);
    current.base = { phase: 'downloading', depot: current.id, part: index + 1, count: sizes.size };
    const values = Array.from(sizes.values());
    const total = values.reduce((sum, v) => sum + v, 0);
    current.total = Number.isSafeInteger(total) && total > 0 ? total : undefined;
    current.before = values.slice(0, index).reduce((sum, v) => sum + v, 0);
  }

  function publish() {
    if (!current || closed) return;
    const { id, percent, written, speed, base, before, total } = current;
    if (!total) {
      report({ ...base, percent, speed });
      return;
    }
    const size = sizes.get(id);
    const confirmed = Math.round((size * (percent || 0)) / 100);
    // Disk writes are block-rounded and can include metadata. Only a real
    // completion report can fill the last part of the track.
    const bytes = Math.max(confirmed, Math.min(written, Math.floor(size * 0.99)));
    const received = before + bytes;
    report({
      ...base,
      ...measurements(received, total, speed),
      percent: (received * 100) / total,
    });
  }

  async function sample() {
    const active = current;
    if (!active || closed || active.reading) return;
    active.reading = true;
    try {
      const value = await readWrites(pid);
      if (closed || current !== active) return;
      if (!Number.isSafeInteger(value)) throw Error('No write counter');
      if (active.previous !== undefined && value >= active.previous) {
        const size = sizes.get(active.id);
        const prior = size && active.previousPercent ? Math.round((size * active.previousPercent) / 100) : 0;
        active.written = Math.max(prior, active.written) + value - active.previous;
      }
      active.previous = value;
      active.previousPercent = active.percent;
      active.speed = rate(value, now());
    } catch {
      // /proc may be restricted. File percentages still work.
      active.speed = undefined;
    } finally {
      active.reading = false;
      if (active === current && !closed) publish();
    }
  }

  function update(status) {
    if (closed) return;
    if (status.phase !== 'downloading') return report(status);
    if (status.depot) {
      if (!sizes.has(status.depot)) sizes.set(status.depot, undefined);
      current = { id: status.depot, written: 0 };
      layout();
      void sample();
    }
    if (!current) return report(status);
    if (status.percent !== undefined) current.percent = Math.max(current.percent || 0, status.percent);
    publish();
  }
  return {
    manifest,
    update,
    sample,
    close() {
      closed = true;
    },
  };
}
module.exports = { manifestBytes, rollingRate, measurements, depotProgress };
