import { catalogArt } from './artworkPool.ts';
type Kind = 'portrait' | 'hero' | 'header';
type Sink = (data: string) => void;
async function load(id: number, kind: Kind, remote: boolean, needed: () => boolean) {
  const api = window.gameManager;
  if (!api?.steamLibrary) return null;
  const local = await api.steamLibrary.cover(id, kind);
  if (local || !remote || !needed()) return local;
  const file = { header: 'header', portrait: 'library_600x900', hero: 'library_hero' }[kind];
  const standard =
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + id + '/' + file + '.jpg';
  try {
    return await api.cacheSteamImage(standard, kind);
  } catch {
    if (!needed() || kind === 'header') return null;
    // Some Steam games only publish versioned capsule and hero paths.
    const artwork = await api.getSteamArtwork(id);
    const url = kind === 'portrait' ? artwork.portraitImage : artwork.heroImage;
    return url && url !== standard && needed() ? await api.cacheSteamImage(url, kind) : null;
  }
}
export function requestSteamArt(id: number, kind: Kind, remote: boolean, cache: boolean, sink: Sink) {
  const key = [id, kind, remote, cache].join('/');
  return catalogArt.request('steam', key, (needed) => load(id, kind, remote, needed), sink);
}
export function clearSteamArt() {
  catalogArt.clear('steam');
}
