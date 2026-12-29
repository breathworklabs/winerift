/** Metadata adapters for Steam Store and the unofficial HLTB website search. */
export interface SteamGameMatch {
  appId: number;
  type?: string;
  name: string;
  headerImage: string;
  portraitImage?: string;
  heroImage?: string;
  steamUrl: string;
  steamDbUrl: string;
}

export interface HltbGameMatch {
  id: string;
  name: string;
  imageUrl?: string;
  releaseYear?: number;
  mainStoryHours?: number;
  mainExtraHours?: number;
  completionistHours?: number;
  allStylesHours?: number;
}

async function json(url: string, init: RequestInit, request: typeof fetch): Promise<unknown> {
  const timeout = AbortSignal.timeout(12000);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const response = await request(url, { ...init, signal });
  if (!response.ok) throw new Error(`Metadata request failed (${response.status})`);
  return response.json();
}

function record(value: unknown): Record<string, any> {
  return value !== null && typeof value === 'object' ? (value as Record<string, any>) : {};
}
function positiveNumber(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export async function searchSteamGames(
  query: string,
  signal?: AbortSignal,
  request: typeof fetch = fetch
): Promise<SteamGameMatch[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  async function lookup(title: string) {
    const data = await json(
      `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=english&cc=US`,
      { signal },
      request
    );
    return record(data).items;
  }
  let items = await lookup(term);
  // Windows folder names often replace a subtitle colon with a spaced dash.
  const subtitle = term.replace(/\s+[-–—]\s+/u, ': ');
  if (Array.isArray(items) && !items.length && subtitle !== term) {
    items = await lookup(subtitle);
  }
  if (!Array.isArray(items)) throw Error('Invalid Steam search response.');
  return items
    .map((raw: unknown) => {
      const item = record(raw);
      const appId = Number(item.id);
      return {
        appId,
        name: String(item.name ?? 'Unknown game'),
        headerImage: typeof item.tiny_image === 'string' ? item.tiny_image : '',
        steamUrl: `https://store.steampowered.com/app/${appId}/`,
        steamDbUrl: `https://steamdb.info/app/${appId}/`,
      };
    })
    .filter((item: SteamGameMatch) => Number.isSafeInteger(item.appId) && item.appId > 0);
}

export async function getSteamGame(
  appId: number,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
  includeArtwork = true
): Promise<SteamGameMatch | null> {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Invalid Steam AppID');
  const data = await json(
    `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=US`,
    { signal },
    request
  );
  const entry = record(record(data)[String(appId)]);
  if (!entry?.success || !entry.data) return null;
  const { portraitImage, heroImage } = includeArtwork
    ? await getSteamArtwork(appId, signal, request)
    : { portraitImage: undefined, heroImage: undefined };
  return {
    appId,
    type: typeof entry.data.type === 'string' ? entry.data.type : undefined,
    portraitImage,
    heroImage,
    name: String(entry.data.name ?? 'Unknown game'),
    headerImage: String(
      entry.data.header_image ?? `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`
    ),
    steamUrl: `https://store.steampowered.com/app/${appId}/`,
    steamDbUrl: `https://steamdb.info/app/${appId}/`,
  };
}

export async function getSteamArtwork(appId: number, signal?: AbortSignal, request: typeof fetch = fetch) {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw Error('Invalid Steam AppID');
  const input = JSON.stringify({
    ids: [{ appid: appId }],
    context: { language: 'english', country_code: 'US' },
    data_request: { include_assets: true },
  });
  let portraitImage: string | undefined, heroImage: string | undefined;
  try {
    const assetsData = record(
      await json(
        `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(input)}`,
        { signal },
        request
      )
    );
    const assets = record(record(assetsData.response).store_items?.[0]?.assets);
    const format = assets.asset_url_format;
    function asset(name: unknown): string | undefined {
      if (
        typeof format !== 'string' ||
        !format.startsWith(`steam/apps/${appId}/`) ||
        !format.includes('${FILENAME}') ||
        format.includes('..') ||
        typeof name !== 'string' ||
        name.includes('..') ||
        name.startsWith('/')
      )
        return undefined;
      return `https://shared.fastly.steamstatic.com/store_item_assets/${format.replace('${FILENAME}', name)}`;
    }
    portraitImage = asset(assets.library_capsule);
    heroImage = asset(assets.library_hero);
  } catch {
    /* Optional artwork can be unavailable. */
  }
  return { portraitImage, heroImage };
}

const HLTB_ORIGIN = 'https://howlongtobeat.com';
const HLTB_HEADERS = {
  'User-Agent': 'Mozilla/5.0',
  Accept: 'application/json',
  Origin: HLTB_ORIGIN,
  Referer: `${HLTB_ORIGIN}/`,
};
async function hltbJson(url: string, init: RequestInit, request: typeof fetch): Promise<unknown> {
  const timeout = AbortSignal.timeout(12000);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const response = await request(url, { ...init, signal });
  if (!response.ok) {
    const suffix =
      response.status === 403 || response.status === 401
        ? ' The site rejected this request; no retry will be attempted. Open HowLongToBeat directly.'
        : ' Open HowLongToBeat directly and try again later.';
    throw new Error(`HowLongToBeat returned HTTP ${response.status}.${suffix}`);
  }
  if (response.headers.get('content-type')?.includes('text/html'))
    throw new Error('HowLongToBeat sent an HTML page. Open the website directly.');
  return response.json();
}
let hltbToken: { value: string; expires: number } | undefined;
async function getHltbToken(signal?: AbortSignal, request: typeof fetch = fetch): Promise<string> {
  if (hltbToken && hltbToken.expires > Date.now()) return hltbToken.value;
  const init = await hltbJson(
    `${HLTB_ORIGIN}/api/search/site/init?t=${Date.now()}`,
    { headers: HLTB_HEADERS, signal },
    request
  );
  const token = record(init).token;
  if (typeof token !== 'string' || token.length === 0)
    throw new Error('HowLongToBeat did not provide a search token. Open the website and try again later.');
  hltbToken = { value: token, expires: Date.now() + 5 * 60 * 1000 };
  return token;
}

function secondsToHours(value: unknown): number | undefined {
  const seconds = positiveNumber(value);
  return seconds === undefined ? undefined : Math.round(seconds / 360) / 10;
}

export async function searchHowLongToBeat(
  query: string,
  signal?: AbortSignal,
  request: typeof fetch = fetch
): Promise<HltbGameMatch[]> {
  const search = query.trim().slice(0, 200);
  if (search.length < 2) return [];
  const token = await getHltbToken(signal, request);
  const data = await hltbJson(
    `${HLTB_ORIGIN}/api/search/site`,
    {
      method: 'POST',
      headers: { ...HLTB_HEADERS, 'Content-Type': 'application/json', 'x-auth-token': token },
      body: JSON.stringify({
        searchType: 'games',
        searchTerms: search.split(/\s+/),
        searchPage: 1,
        size: 20,
        searchOptions: {
          games: {
            userId: 0,
            platform: '',
            sortCategory: 'popular',
            rangeCategory: 'main',
            rangeTime: { min: null, max: null },
            gameplay: { perspective: '', flow: '', genre: '' },
            year: '',
            modifier: '',
          },
          users: { sortCategory: 'postcount' },
          lists: { sortCategory: 'follows' },
          filter: '',
          sort: 0,
          randomizer: 0,
        },
        useCache: true,
      }),
      signal,
    },
    request
  );
  const payload = record(data);
  if (!Array.isArray(payload.data)) throw new Error('Invalid HowLongToBeat response.');
  const rows = payload.data;
  return rows
    .map((raw: unknown) => {
      const row = record(raw);
      const image = typeof row.game_image === 'string' && row.game_image ? row.game_image : undefined;
      const year = positiveNumber(row.release_world);
      return {
        id: String(row.game_id),
        name: String(row.game_name ?? 'Unknown game'),
        imageUrl: image ? new URL(image, HLTB_ORIGIN).toString() : undefined,
        releaseYear: year,
        mainStoryHours: secondsToHours(row.comp_main),
        mainExtraHours: secondsToHours(row.comp_plus),
        completionistHours: secondsToHours(row.comp_100),
        allStylesHours: secondsToHours(row.comp_all),
      };
    })
    .filter((game: HltbGameMatch) => /^[1-9]\d{0,15}$/.test(game.id) && !!game.name.trim());
}

/** Clear cached HLTB auth token; exported for deterministic tests. */
export function resetMetadataSession(): void {
  hltbToken = undefined;
}
