import test from 'node:test';
import assert from 'node:assert/strict';
import { getSteamGame, searchSteamGames, searchHowLongToBeat, resetMetadataSession } from './metadata.ts';

const originalFetch = globalThis.fetch;
function mockFetch(handler: (url: string, init?: RequestInit) => unknown) {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
    new Response(JSON.stringify(handler(String(input), init)), { status: 200 })) as typeof fetch;
}
test.afterEach(() => {
  globalThis.fetch = originalFetch;
  resetMetadataSession();
});

test('Steam search trims query, rejects bad rows and creates safe canonical links', async () => {
  mockFetch(() => ({
    items: [
      { id: 123, name: 'Example', tiny_image: 'https://shared.akamai.steamstatic.com/hashed/capsule.jpg' },
      { id: 'bad' },
    ],
  }));
  assert.deepEqual(await searchSteamGames(' Example '), [
    {
      appId: 123,
      name: 'Example',
      headerImage: 'https://shared.akamai.steamstatic.com/hashed/capsule.jpg',
      steamUrl: 'https://store.steampowered.com/app/123/',
      steamDbUrl: 'https://steamdb.info/app/123/',
    },
  ]);
  assert.deepEqual(await searchSteamGames(' x '), []);
});

test('Steam details handles unavailable app and validates ID', async () => {
  mockFetch(() => ({ '42': { success: false } }));
  assert.equal(await getSteamGame(42), null);
  await assert.rejects(getSteamGame(0), /Invalid Steam AppID/);
});

test('HLTB obtains a token with standard site headers then normalizes hours and image URL', async () => {
  let requests = 0;
  let initHeaders: HeadersInit | undefined;
  mockFetch((url, init) => {
    requests++;
    if (url.includes('/init?')) {
      initHeaders = init?.headers;
      return { token: 't' };
    }
    return {
      data: [
        {
          game_id: 7,
          game_name: 'Game',
          game_image: '/g.png',
          release_world: 2020,
          comp_main: 36000,
          comp_plus: 0,
          comp_100: '108000',
        },
        { game_name: 'missing id' },
      ],
    };
  });
  assert.deepEqual(await searchHowLongToBeat(' x '), []);
  const rows = await searchHowLongToBeat(' Game ');
  assert.equal(requests, 2);
  assert.equal(new Headers(initHeaders).get('User-Agent'), 'Mozilla/5.0');
  assert.equal(new Headers(initHeaders).get('Accept'), 'application/json');
  assert.deepEqual(rows[0], {
    id: '7',
    name: 'Game',
    imageUrl: 'https://howlongtobeat.com/g.png',
    releaseYear: 2020,
    mainStoryHours: 10,
    mainExtraHours: undefined,
    completionistHours: 30,
    allStylesHours: undefined,
  });
  assert.equal(rows.length, 1);
});

test('HLTB surfaces 403 and does not retry or probe alternate endpoints', async () => {
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return new Response('blocked', { status: 403 });
  }) as typeof fetch;
  await assert.rejects(
    searchHowLongToBeat('Rayman'),
    /HowLongToBeat returned HTTP 403.*no retry will be attempted/
  );
  assert.equal(requests, 1);
});

test('Steam retries a spaced dash as a subtitle only after an empty search', async () => {
  const queries: string[] = [];
  mockFetch((url) => {
    const term = new URL(url).searchParams.get('term')!;
    queries.push(term);
    return { items: term === 'Age of Mythology - Retold' ? [] : [{ id: 1934680, name: term }] };
  });
  assert.equal((await searchSteamGames('Age of Mythology - Retold'))[0]?.appId, 1934680);
  await searchSteamGames('Another - Game');
  assert.deepEqual(queries, ['Age of Mythology - Retold', 'Age of Mythology: Retold', 'Another - Game']);
});

test('HLTB surfaces HTML verification pages without sending a title or retrying', async () => {
  const calls: string[] = [];
  await assert.rejects(
    searchHowLongToBeat('Unmatched game', undefined, async (url) => {
      calls.push(String(url));
      return new Response('<html><title>Client Challenge</title></html>', {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }),
    /HowLongToBeat sent an HTML page/
  );
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0]).pathname, '/api/search/site/init');
  assert.ok(!calls[0].includes('Unmatched'));
});
