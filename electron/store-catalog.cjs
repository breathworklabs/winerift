const { digest, fetchBytes } = require('./store-tools.cjs');
function identity(store, value) {
  const key = String(value);
  if (
    !(store === 'gog'
      ? /^[1-9]\d{0,15}$/.test(key)
      : store === 'epic' && typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,150}$/.test(key))
  )
    throw Error('Invalid store ID');
  return { store, key, id: store + '-' + digest(store + ':' + key).slice(0, 40) };
}
function artUrl(store, value) {
  if (!value) return;
  try {
    const url = new URL(value.startsWith('//') ? 'https:' + value : value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    const domains =
      store === 'gog'
        ? ['gog-statics.com', 'gog.com']
        : ['epicgames.com', 'unrealengine.com', 'akamaized.net'];
    if (domains.some((host) => url.hostname.endsWith('.' + host))) return url.href;
  } catch {
    /* missing artwork */
  }
}
function epicLibrary(items) {
  if (!Array.isArray(items)) throw Error('Invalid Epic catalog');
  return items
    .filter(
      (item) =>
        /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,150}$/.test(item?.app_name || '') &&
        typeof item.app_title === 'string' &&
        item.app_title.trim()
    )
    .map((item) => {
      const images = item.metadata?.keyImages || [];
      const art = (types) =>
        types.map((type) => artUrl('epic', images.find((i) => i.type === type)?.url)).find(Boolean);
      const win = item.asset_infos?.Windows;
      return {
        ...identity('epic', item.app_name),
        name: item.app_title.slice(0, 300),
        version: win?.build_version || String(win).match(/build_version='([^']+)'/)?.[1],
        unsupported: !win,
        portrait: art(['DieselGameBoxTall', 'OfferImageTall', 'Thumbnail', 'DieselGameBox']),
        header: art(['DieselGameBox', 'OfferImageWide', 'Featured', 'DieselStoreFrontWide', 'Thumbnail']),
      };
    });
}
async function json(url, headers) {
  const bytes = await fetchBytes(url, { headers, redirect: 'error' });
  try {
    return JSON.parse(bytes.toString());
  } catch {
    throw Error('Invalid store response');
  }
}
async function gogLibrary(auth, old = [], request = json) {
  if (!auth?.access_token || !/^\d+$/.test(auth.user_id)) throw Error('GOG login expired');
  const headers = { Authorization: 'Bearer ' + auth.access_token };
  const ids = new Set(),
    seen = new Set();
  let token = '';
  do {
    if (seen.has(token) || seen.size >= 1000) throw Error('Invalid GOG pagination');
    seen.add(token);
    const url = new URL('https://galaxy-library.gog.com/users/' + auth.user_id + '/releases');
    if (token) url.searchParams.set('page_token', token);
    const page = await request(url.href, headers);
    for (const item of page.items)
      if (item.platform_id === 'gog') ids.add(identity('gog', item.external_id).key);
    token = page.next_page_token;
  } while (token);
  const cache = new Map(old.filter((g) => g.header && !g.name.startsWith('GOG #')).map((g) => [g.key, g]));
  const list = [...ids],
    games = [];
  async function worker() {
    while (list.length) {
      const key = list.pop();
      if (cache.has(key)) {
        games.push(cache.get(key));
        continue;
      }
      const release = await request('https://gamesdb.gog.com/platforms/gog/external_releases/' + key).catch(
        () => null
      );
      const game = release?.game;
      const url = (asset) => asset?.url_format?.replace('{formatter}', '').replace('{ext}', 'jpg');
      if (game && release.title?.['*']) {
        if (release.type === 'dlc') continue;
        games.push({
          ...identity('gog', key),
          name: release.title['*'].slice(0, 300),
          portrait: artUrl('gog', url(game.vertical_cover || game.cover)),
          header: artUrl('gog', url(game.background || game.horizontal_artwork)),
          unsupported:
            !!release.supported_operating_systems?.length &&
            !release.supported_operating_systems.some((p) => p.slug === 'windows'),
        });
        continue;
      }
      const product = await request('https://api.gog.com/products/' + key).catch(() => null);
      const images = product?.images;
      const cover = images?.logo2x || images?.logo;
      games.push({
        ...identity('gog', key),
        name: product?.title?.trim().slice(0, 300) || 'GOG #' + key,
        portrait: artUrl('gog', images?.coverVertical || images?.boxArtImage || cover),
        header: artUrl('gog', images?.background || images?.backgroundV2 || cover),
      });
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  return games;
}
function sizes(table) {
  const entries = {};
  for (const [lang, row] of Object.entries(table || {})) {
    if (lang !== '*' && !/^[a-zA-Z]{2,3}([-_][a-zA-Z0-9]{2,8})?$/.test(lang)) continue;
    entries[lang] = { disk: Number(row.disk_size) || 0, download: Number(row.download_size) || 0 };
  }
  return entries;
}
function details(store, info) {
  if (store === 'epic') {
    if (!info.manifest) throw Error('Brak wersji Windows.');
    return {
      disk: info.manifest.disk_size,
      download: info.manifest.download_size,
      version: info.game?.version,
      dlcs: info.game?.owned_dlc?.length || 0,
    };
  }
  if (!info.folder_name || !info.buildId) throw Error('Brak wersji Windows.');
  return {
    ...sizes(info.size)['*'],
    languagesSize: sizes(info.size),
    addons: (info.dlcs || []).map((dlc) => sizes(dlc.size)),
    version: String(info.buildId),
    languages: info.languages,
    dlcs: info.dlcs?.length || 0,
    folder: info.folder_name,
  };
}
async function inspect(client, game, signal) {
  const raw = await client.run(
    ['info', game.key, ...(game.store === 'epic' ? ['--json'] : ['--platform', 'windows'])],
    { signal }
  );
  return details(game.store, JSON.parse(raw));
}
module.exports = { identity, epicLibrary, gogLibrary, inspect, details, artUrl };
