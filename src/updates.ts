export type SteamNewsItem = {
  title: string;
  url: string;
  date: number;
  summary: string;
  windowsVersion?: string;
  publisherVersion?: string;
};
export async function fetchSteamNews(
  appId: number,
  signal?: AbortSignal,
  request: typeof fetch = fetch
): Promise<SteamNewsItem[]> {
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Nieprawidłowy identyfikator Steam.');
  const url = new URL('https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/');
  url.searchParams.set('feeds', 'steam_community_announcements');
  url.searchParams.set('appid', String(appId));
  url.searchParams.set('count', '8');
  const response = await request(url, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`Steam News: błąd ${response.status}`);
  const json = (await response.json()) as { appnews?: { newsitems?: unknown[] } };
  if (!Array.isArray(json.appnews?.newsitems)) throw new Error('Steam News: brak danych.');
  return json.appnews.newsitems.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.title !== 'string' || typeof item.url !== 'string' || !Number.isFinite(item.date))
      return [];
    let link: URL;
    try {
      link = new URL(item.url);
    } catch {
      return [];
    }
    if (
      link.protocol !== 'https:' ||
      !['store.steampowered.com', 'steamcommunity.com', 'steamstore-a.akamaihd.net'].includes(link.hostname)
    )
      return [];
    const version = windowsRelease(item.title, typeof item.contents === 'string' ? item.contents : '');
    const published = publisherRelease(
      appId,
      item.title,
      typeof item.contents === 'string' ? item.contents : ''
    );
    return [
      {
        ...(version ? { windowsVersion: version } : published ? { publisherVersion: published } : {}),
        title: item.title,
        url: link.toString(),
        date: Number(item.date),
        summary:
          typeof item.contents === 'string' ? item.contents.replace(/\[\/?[^\]]+\]/g, '').slice(0, 250) : '',
      },
    ];
  });
}

// Only compare explicit Windows releases. Dates, Steam build IDs and engine
// versions do not share a numbering scheme with the publisher's game version.
export function windowsRelease(title: string, body: string): string | undefined {
  if (
    /\bserver\b/i.test(title) ||
    !/\b(hotfix|patch|update|release)\b/i.test(title) ||
    /\b(beta|experimental|preview|test branch|demo|edition|upcoming|rollback|DLC)\b/i.test(title + ' ' + body)
  )
    return;
  const text = body.replace(/\[[^\]]+\]/g, ' ').replace(/\s+/g, ' ');
  const matches = [
    ...text.matchAll(/\bWindows(?: version)?\s*:\s*v?(\d{1,6}(?:\.\d{1,8}){1,4})(?=\s|$|[,;])/gi),
  ];
  if (matches.length === 1 && !/\b(?:alpha|rc|unstable)\b/i.test(text)) return matches[0][1];
}

export function compareRelease(local?: string, remote?: string) {
  const parse = (value?: string) =>
    /^v?\d{1,6}(?:\.\d{1,8}){1,4}$/i.test(value?.trim() || '')
      ? value!.trim().replace(/^v/i, '').split('.').map(Number)
      : null;
  const a = parse(local),
    b = parse(remote);
  if (!a || !b || a.length !== b.length) return 'unknown';
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? 'newer' : 'ahead';
  return 'equal';
}

export function publisherRelease(appId: number, title: string, body: string) {
  if (appId === 2272360 && !/\b(beta|experimental|preview|test branch|rollback)\b/i.test(body))
    return title
      .trim()
      .match(/^Warhammer 40,000: Dawn of War IV [–-] (?:Hotfix Update|Patch) (\d+\.\d+\.\d+)$/i)?.[1];
  if (appId === 1363080)
    return title.match(/^Version (\d+\.\d+\.\d+) gets promoted to the default branch$/i)?.[1];
  if (
    appId === 3407390 &&
    /^(Hotfix|Update) #\d+/i.test(title) &&
    !/\b(beta|experimental|preview|test branch|edition|Mac|Linux|rollback)\b/i.test(title + ' ' + body)
  ) {
    const versions = [...body.matchAll(/\bVersion\s*[:–-]\s*(\d+\.\d+\.\d+)(?=\]|\[|\s|$)/gi)];
    if (versions.length === 1) return versions[0][1];
  }
}

export function latestRelease(items: SteamNewsItem[] | null) {
  return items?.filter((i) => i.windowsVersion || i.publisherVersion).sort((a, b) => b.date - a.date)[0];
}

export function readNewsCache(id: number) {
  try {
    const data = JSON.parse(localStorage.getItem('steam-news-v2:' + id) || 'null');
    if (Array.isArray(data?.items) && Number.isFinite(data.checked)) {
      const items: SteamNewsItem[] = data.items.filter(
        (i: SteamNewsItem) =>
          i &&
          typeof i.title === 'string' &&
          typeof i.url === 'string' &&
          Number.isFinite(i.date) &&
          (i.windowsVersion === undefined || typeof i.windowsVersion === 'string') &&
          (i.publisherVersion === undefined || typeof i.publisherVersion === 'string')
      );
      return { items, checked: Number(data.checked) };
    }
  } catch {
    /* Cache is optional. */
  }
}
export function saveNewsCache(id: number, items: SteamNewsItem[], checked: number) {
  try {
    localStorage.setItem('steam-news-v2:' + id, JSON.stringify({ items, checked }));
  } catch {
    /* Cache is optional. */
  }
}

// Local installations are checked independently of remote catalogs and news.
export function needsRefresh(checked?: number, now = Date.now()) {
  return !checked || !Number.isSafeInteger(checked) || checked > now || now - checked >= 6 * 3600000;
}
