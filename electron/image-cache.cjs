const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const HOSTS = new Set([
  'shared.fastly.steamstatic.com',
  'shared.akamai.steamstatic.com',
  'cdn.akamai.steamstatic.com',
  'cdn.cloudflare.steamstatic.com',
  'steamcdn-a.akamaihd.net',
  'media.steampowered.com',
]);
const EXTENSIONS = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/avif', 'avif'],
]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_BYTES = 12 * 1024 * 1024;
const KINDS = new Set(['portrait', 'header', 'hero']);

function validateUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Nieprawidłowy adres grafiki.');
  }
  if (
    url.protocol !== 'https:' ||
    !HOSTS.has(url.hostname.toLowerCase()) ||
    url.username ||
    url.password ||
    url.port
  )
    throw new Error('Do cache można pobierać wyłącznie grafiki z dozwolonych hostów Steam.');
  return url;
}

async function findCached(dir, key) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const entry = entries.find((item) => item.isFile() && item.name.startsWith(`${key}.`));
  return entry ? path.join(dir, entry.name) : null;
}

async function readBody(response, limit) {
  if (!response.body || typeof response.body[Symbol.asyncIterator] !== 'function')
    throw new Error('Serwer nie zwrócił strumienia grafiki.');
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > limit) throw new Error('Grafika przekracza dozwolony rozmiar.');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('Grafika przekracza dozwolony rozmiar.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function fetchSteamImage(input, options = {}) {
  const { cacheRoot, kind, fetchImpl = globalThis.fetch, maxBytes = MAX_BYTES } = options;
  if (!cacheRoot || !KINDS.has(kind)) throw new Error('Nieprawidłowa konfiguracja cache obrazów.');
  let url = validateUrl(input);
  const key = crypto.createHash('sha256').update(url.toString()).digest('hex');
  const dir = path.join(path.resolve(cacheRoot), kind);
  if (options.persist !== false) await fs.mkdir(dir, { recursive: true });
  const cached = options.persist !== false && (await findCached(dir, key));
  if (cached) return cached;
  let response;
  for (let hop = 0; hop <= 3; hop++) {
    response = await fetchImpl(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg' },
    });
    if (!REDIRECTS.has(response.status)) break;
    if (hop === 3) throw new Error('Zbyt wiele przekierowań pobierania grafiki.');
    const location = response.headers.get('location');
    if (!location) throw new Error('Serwer zwrócił nieprawidłowe przekierowanie.');
    url = validateUrl(new URL(location, url).toString());
  }
  if (!response?.ok)
    throw new Error(`Nie udało się pobrać grafiki (HTTP ${response?.status ?? 'brak odpowiedzi'}).`);
  const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = EXTENSIONS.get(mime);
  if (!ext) throw new Error('Serwer zwrócił nieobsługiwany typ grafiki.');
  const data = await readBody(response, maxBytes);
  if (!data.length) throw new Error('Pobrana grafika jest pusta.');
  options.signal?.throwIfAborted();
  if (options.persist === false) return 'data:' + mime + ';base64,' + data.toString('base64');
  const destination = path.join(dir, `${key}.${ext}`);
  const temporary = path.join(dir, `.${key}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    await fs.writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    // Another request may have won the race. Keep the existing immutable cache entry.
    const raced = await findCached(dir, key);
    if (raced) return raced;
    try {
      await fs.link(temporary, destination);
      return destination;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const winner = await findCached(dir, key);
      if (winner) return winner;
      throw error;
    }
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {});
  }
}

module.exports = { fetchSteamImage, validateUrl, STEAM_IMAGE_HOSTS: [...HOSTS], MAX_IMAGE_BYTES: MAX_BYTES };
