const { readProducts } = require('./steam-appinfo.cjs');
const { validId } = require('./steam-local.cjs');

const platforms = ['windows', 'linux'];
const bytes = (n) => Number.isSafeInteger(n) && n > 0;
const quantity = (value) =>
  typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d{1,16}$/.test(value)
      ? Number(value)
      : NaN;
const systems = (value) =>
  typeof value === 'string'
    ? value
        .toLowerCase()
        .split(',')
        .map((os) => os.trim())
        .filter(Boolean)
    : [];

// Match the public branch and the launcher's default architecture and language.
// The account's actual DLC entitlements are not part of public product metadata.
function baseSizes(info) {
  const osList = systems(info?.common?.oslist);
  const parts = Object.entries(info?.depots || {})
    .filter(
      ([key, dep]) =>
        /^[1-9]\d{0,9}$/.test(key) &&
        dep &&
        !Number(dep.dlcappid) &&
        !Number(dep.depotfromapp) &&
        dep.manifests?.public
    )
    .map(([, dep]) => dep);
  const available = new Set(osList.length ? osList : parts.flatMap((d) => systems(d.config?.oslist)));
  if (!available.size) available.add('windows');
  const result = {};
  for (const os of platforms) {
    if (!available.has(os)) continue;
    let disk = 0,
      download = 0;
    for (const part of parts) {
      const config = part.config || {};
      const list = systems(config.oslist);
      if (
        (list.length && !list.includes(os)) ||
        (config.osarch && String(config.osarch) !== '64') ||
        (config.language && config.language !== 'english') ||
        /^(?:1|true)$/i.test(config.lowviolence)
      )
        continue;
      const main = part.manifests.public;
      const size = quantity(main.size);
      if (size === 0) continue;
      if (!bytes(size)) {
        disk = 0;
        break;
      }
      disk += size;
      const compressed = quantity(main.download);
      download += bytes(compressed) ? compressed : NaN;
    }
    if (bytes(disk)) result[os] = { disk, download: bytes(download) ? download : undefined };
  }
  return result.linux || result.windows ? result : undefined;
}

function normalized(saved) {
  const result = {};
  for (const os of platforms) {
    const item = saved?.[os];
    if (bytes(item?.disk))
      result[os] = {
        disk: item.disk,
        download: bytes(item.download) ? item.download : undefined,
      };
  }
  return result.linux || result.windows ? result : undefined;
}

// The public lookup is an explicit fallback for a single missing game. It does
// not receive a title, library, account credentials, SteamID or installation path.
async function publicSizes(request, id) {
  const response = await request('https://api.steamcmd.net/v1/info/' + id, {
    signal: AbortSignal.timeout(9000),
    credentials: 'omit',
    redirect: 'error',
  });
  if (!response.ok || !response.body) throw Error('No product info');
  const chunks = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > 4 * 1024 * 1024) throw Error('Product info too large');
    chunks.push(part);
  }
  const info = JSON.parse(Buffer.concat(chunks, size).toString()).data?.[id];
  if (quantity(info?.appid) !== id) return;
  return baseSizes(info);
}

const week = 7 * 86400000;
const cacheKey = (id) => ['steam-public-size', id];
function steamEstimates(policy, read = readProducts) {
  let online = new Map();
  let local = new Map(),
    previous,
    pending,
    epoch = 0;
  function get(id) {
    const value = online.get(id);
    const cached = local.get(id);
    if (!value || value.expiresAt <= Date.now()) return cached;
    if (!cached) return value.sizes;
    // A partial response must not hide locally available editions or data.
    const merged = { ...cached };
    for (const os of platforms) {
      const extra = value.sizes[os];
      if (extra && (!cached[os] || (!cached[os].download && cached[os].disk === extra.disk)))
        merged[os] = extra;
    }
    return merged;
  }
  async function load(clients, ids, stamp, cache) {
    const generation = cache?.generation;
    const next = new Map();
    await read(clients, ids, (id, info) => {
      const sizes = baseSizes(info);
      if (sizes && !next.has(id)) next.set(id, sizes);
    });
    const saved = new Map();
    if (cache && typeof cache.index === 'function') {
      const has = await cache.index();
      for (const id of ids) {
        if (!has(cacheKey(id)) || online.has(id)) continue;
        const entry = await cache.entry(cacheKey(id));
        const sizes = normalized(entry?.value);
        if (sizes) saved.set(id, { expiresAt: entry.expiresAt, sizes });
      }
    }
    if (stamp !== epoch || cache !== policy?.gameCache || generation !== cache?.generation) return false;
    for (const [id, item] of saved) if (!online.has(id)) online.set(id, item);
    const changed =
      saved.size ||
      local.size !== next.size ||
      Array.from(next).some(([id, val]) => JSON.stringify(local.get(id)) !== JSON.stringify(val));
    local = next;
    return !!changed;
  }
  async function observe(clients, owned) {
    let expired = false;
    for (const [id, value] of online)
      if (value.expiresAt <= Date.now()) {
        online.delete(id);
        expired = true;
      }
    const ids = owned.map((g) => g.appId).filter(validId);
    const cache = policy?.gameCache;
    const key = JSON.stringify([clients, ids, cache?.generation]);
    if (previous?.key === key && previous.until > Date.now()) {
      // Only the caller that started a read should invalidate the catalog.
      if (pending) await pending;
      return expired;
    }
    previous = { key, until: Date.now() + 300000 };
    const stamp = ++epoch;
    pending = load(clients, ids, stamp, cache)
      .catch(() => false)
      .finally(() => {
        if (stamp === epoch) pending = undefined;
      });
    return (await pending) || expired;
  }
  async function lookup(id) {
    if (!validId(id) || !policy?.get?.().metadata) return false;
    const prior = online.get(id);
    if (prior?.expiresAt > Date.now()) return true;
    const cache = policy.gameCache;
    const generation = cache?.generation;
    const session = online;
    const sizes = await policy
      .run('metadata', cacheKey(id), (request) => publicSizes(request, id))
      .catch(() => null);
    if (!sizes || session !== online || !policy.get().metadata || generation !== cache?.generation)
      return false;
    online.set(id, { expiresAt: Date.now() + week, sizes });
    await cache?.put(cacheKey(id), sizes, generation);
    return true;
  }
  function clear() {
    epoch++;
    previous = pending = undefined;
    online = new Map();
    local.clear();
  }
  return { get, observe, lookup, clear };
}
module.exports = { baseSizes, steamEstimates };
