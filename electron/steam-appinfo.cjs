// Read-only product metadata. Never modify Steam's files or read account state.
// Format reference https://github.com/xPaw/SteamAppInfo#shard-files-version-42
const fs = require('node:fs/promises');
const path = require('node:path');
const { validId } = require('./steam-local.cjs');

function bucket(id) {
  let h = Math.imul(id ^ (id >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) & 255).toString(16).padStart(2, '0');
}

const depot = {
  config: { oslist: true, osarch: true, language: true, lowviolence: true },
  dlcappid: true,
  depotfromapp: true,
  manifests: { public: { size: true, download: true } },
};
const schema = {
  appinfo: { appid: true, common: { oslist: true }, depots: {} },
};

// Binary KeyValues. Keep just the fields needed to estimate the public build.
// The index supplies the exact byte range of each app. A bad record cannot
// advance the cursor into a neighboring app or introduce new property names.
function product(data, keys) {
  let pos = 0;
  function read(level, fields) {
    if (level > 32) throw Error('Invalid AppInfo nesting');
    const obj = fields ? Object.create(null) : undefined;
    while (pos < data.length) {
      const type = data[pos++];
      if (type === 8) return obj;
      const name = keys[data.readUInt32LE(pos)];
      pos += 4;
      if (name === undefined) throw Error('Invalid AppInfo key');
      const field =
        fields === schema.appinfo.depots && /^[1-9]\d{0,9}$/.test(name)
          ? depot
          : fields && Object.hasOwn(fields, name)
            ? fields[name]
            : undefined;
      if (type === 0) {
        const child = read(level + 1, field && field !== true ? field : undefined);
        if (child) obj[name] = child;
        continue;
      }
      let value;
      if (type === 1) {
        const end = data.indexOf(0, pos);
        if (end < 0) throw Error('Unterminated AppInfo value');
        if (field === true && end - pos < 512) value = data.toString('utf8', pos, end);
        pos = end + 1;
      } else if (type === 2 || type === 3 || type === 4 || type === 6) {
        if (field === true && type === 2) value = data.readUInt32LE(pos);
        pos += 4;
      } else if (type === 7 || type === 10) {
        if (field === true) value = Number(data.readBigUInt64LE(pos));
        pos += 8;
      } else throw Error('Unsupported AppInfo value');
      if (value !== undefined) obj[name] = value;
    }
    throw Error('Truncated AppInfo record');
  }
  return read(0, schema)?.appinfo;
}

function appInfo(data, ids, consume) {
  if (data.length < 16 || data.readUInt32LE(4) !== 1) return;
  const records = [];
  const u32 = (offset) => data.readUInt32LE(offset);
  let start, end, count;
  if (u32(0) === 0x0756442a) {
    // v42 uses an index followed by a string table and per-app records.
    if (data.length < 44 || u32(12) !== 256 || u32(16) > 100000) return;
    start = 44 + u32(20);
    end = start + u32(28);
    count = u32(24);
    if (end + u32(32) !== data.length) return;
    let pos = 44;
    for (let i = 0; i < u32(16); i++) {
      if (pos + 16 > start) return;
      const id = u32(pos),
        offset = end + u32(pos + 4),
        size = u32(pos + 8);
      if (ids.has(id) && size > 20 && offset + size <= data.length)
        records.push([id, offset + 20, offset + size]);
      pos += 16 + u32(pos + 12);
    }
    if (pos !== start) return;
  } else if (u32(0) === 0x07564429) {
    // v41 stores all apps in one file with a trailing string table.
    const table = Number(data.readBigUInt64LE(8));
    if (table < 16 || table + 4 > data.length) return;
    start = table + 4;
    end = data.length;
    count = u32(table);
    let pos = 16;
    while (pos + 8 <= table && u32(pos)) {
      const id = u32(pos),
        size = u32(pos + 4);
      if (pos + 8 + size > table) return;
      if (ids.has(id) && size > 60) records.push([id, pos + 68, pos + 8 + size]);
      pos += 8 + size;
    }
  } else return;
  if (!records.length || count > 500000 || count > end - start) return;
  const keys = [];
  const strings = data.subarray(start, end);
  let pos = 0;
  for (let i = 0; i < count; i++) {
    const next = strings.indexOf(0, pos);
    if (next < 0) return;
    keys.push(next - pos <= 64 ? strings.toString('utf8', pos, next).toLowerCase() : '');
    pos = next + 1;
  }
  for (const [id, from, to] of records) {
    if (to - from > 4 * 1024 * 1024) continue;
    try {
      const info = product(data.subarray(from, to), keys);
      if (Number(info?.appid) === id) consume(id, info);
    } catch {
      // An incomplete entry is not a zero-byte game.
    }
  }
}

async function readProducts(clients, ids, consume) {
  const wanted = new Set(ids.filter(validId));
  if (!wanted.size) return;
  const groups = new Set(Array.from(wanted, bucket));
  const mb = 1024 * 1024;
  let budget = 128 * mb;
  async function read(file, limit) {
    let handle;
    try {
      if ((await fs.realpath(file)) !== file) return;
      handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const info = await handle.stat();
      if (!info.isFile() || info.size > limit || info.size > budget) return;
      budget -= info.size;
      const data = Buffer.alloc(info.size);
      if ((await handle.read(data, 0, data.length, 0)).bytesRead === data.length)
        appInfo(data, wanted, consume);
    } catch {
      // The client is optional and may replace its cache during an update.
    } finally {
      await handle?.close().catch(() => {});
    }
  }
  for (const client of clients) {
    const base = path.join(client, 'appcache');
    const shards = path.join(base, 'appinfo');
    const available = new Set(await fs.readdir(shards).catch(() => []));
    const files = Array.from(groups, (s) => 'appinfo_' + s + '.vdf').filter((n) => available.has(n));
    if (!files.length) await read(path.join(base, 'appinfo.vdf'), 96 * mb);
    for (let i = 0; i < files.length && budget > 0; i += 8)
      await Promise.all(files.slice(i, i + 8).map((name) => read(path.join(shards, name), 8 * mb)));
  }
}

module.exports = { readProducts, appInfo, bucket };
