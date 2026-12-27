const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { localArt } = require('./steam-local.cjs');
const { androidKey, steamId } = require('./stream-shares.cjs');

const digest = (value) => createHash('sha256').update(value).digest('hex');

async function cachedPicture(dir, game, kind) {
  // Reuse only artwork already on this computer. Do not fetch a URL on a heartbeat.
  if (steamId(game.id)) {
    return (
      (await localArt(game.clients, game.appId, kind, true)) ||
      localArt(game.clients, game.appId, 'header', true)
    );
  }
  if (['gog', 'epic'].includes(game.store?.store)) {
    const url = game.store[kind === 'portrait' ? 'portrait' : 'header'];
    if (typeof url === 'string') {
      const file = path.join(dir, 'stores', game.store.store, 'art', digest(url));
      const stat = await fs.lstat(file).catch(() => null);
      if (stat?.isFile() && stat.size <= 12 * 1024 * 1024) return { file, stamp: [stat.mtimeMs, stat.size] };
    }
  }
  const tests = [];
  if (kind === 'portrait') tests.push(['covers', game.id + '.poster'], ['covers', game.id]);
  for (const type of kind === 'hero' ? ['hero', 'header'] : ['portrait', 'header']) {
    const url = game.steam?.[type + 'Image'];
    if (typeof url === 'string') tests.push(['image-cache/' + type, digest(url)]);
  }
  for (const [subdir, key] of tests) {
    for (const ext of ['jpg', 'png', 'jpeg', 'webp']) {
      const file = path.join(dir, subdir, key + '.' + ext);
      const stat = await fs.lstat(file).catch(() => null);
      if (stat?.isFile() && stat.size <= 12 * 1024 * 1024) return { file, stamp: [stat.mtimeMs, stat.size] };
    }
  }
}

async function jpeg(picture, width) {
  if (!picture) return '';
  const image = require('electron').nativeImage.createFromBuffer(await fs.readFile(picture.file));
  if (image.isEmpty()) return '';
  const size = image.getSize();
  const ratio = Math.min(1, width / size.width, (width === 320 ? 480 : 540) / size.height);
  const buffer = image
    .resize({
      width: Math.max(1, Math.round(size.width * ratio)),
      height: Math.max(1, Math.round(size.height * ratio)),
    })
    .toJPEG(83);
  return buffer.length <= 160 * 1024 ? buffer.toString('base64') : '';
}

async function readHost(dir) {
  let host;
  try {
    host = JSON.parse(await fs.readFile(path.join(dir, 'sunshine.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const { uuid, name, appId } = host;
  if (
    host.version !== 1 ||
    typeof uuid !== 'string' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uuid) ||
    typeof name !== 'string' ||
    !name ||
    name.length > 100 ||
    !Number.isInteger(appId) ||
    appId <= 0 ||
    appId > 2147483647
  )
    throw Error('Sprawdź konfigurację Sunshine.');
  return { uuid, name, appId };
}

function createCatalog(dir, store, resize = jpeg) {
  let cache = new Map();
  async function snapshot() {
    const host = await readHost(dir);
    if (!host) return null;
    const { uuid, name, appId } = host;
    const games = [];
    const next = new Map();
    const shared = await store.shared();
    for (const g of shared) {
      const key = androidKey(g);
      if (games.some((other) => other.key === key))
        throw Error('Powtórzony identyfikator gry na Androidzie.');
      const [cover, hero] = await Promise.all(
        ['portrait', 'hero'].map((kind) => cachedPicture(dir, g, kind))
      );
      const stamp = JSON.stringify([cover, hero]);
      let art = cache.get(key);
      if (art?.stamp !== stamp) {
        art = {
          stamp,
          cover: await resize(cover, 320).catch(() => ''),
          hero: await resize(hero, 960).catch(() => ''),
        };
      }
      next.set(key, art);
      games.push({
        key,
        title: g.name.trim().slice(0, 160),
        seconds: Math.max(0, Math.floor(g.playtimeSeconds || 0)),
      });
    }
    cache = next;
    // Leave room for non-ASCII titles and the framing overhead. Prioritize covers.
    let budget = 3 * 1024 * 1024;
    for (const kind of ['cover', 'hero'])
      for (const game of games) {
        const image = cache.get(game.key)[kind];
        if (image && image.length <= budget) {
          game[kind] = image;
          budget -= image.length;
        }
      }
    const catalog = { version: 1, uuid, name, appId, games };
    return { revision: digest(JSON.stringify(catalog)), catalog };
  }
  return { snapshot };
}
module.exports = { createCatalog, readHost };
