import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchSteamNews, needsRefresh } from './updates.ts';
test('Steam news keeps official HTTPS links and rejects external destinations', async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          appnews: {
            newsitems: [
              {
                title: 'Update',
                url: 'https://store.steampowered.com/news/app/1/view/2',
                date: 123,
                contents: '[b]Changes[/b]',
              },
              { title: 'Bad', url: 'https://example.com/', date: 1 },
            ],
          },
        })
      )) as typeof fetch;
    assert.deepEqual(await fetchSteamNews(1), [
      {
        title: 'Update',
        url: 'https://store.steampowered.com/news/app/1/view/2',
        date: 123,
        summary: 'Changes',
      },
    ]);
  } finally {
    globalThis.fetch = old;
  }
});

import { windowsRelease, compareRelease } from './updates.ts';
test('Windows notices distinguish platforms, editions, branches and ambiguous numbers', () => {
  const body = '[b]Update version:[/b][list][*]Windows: v1.0.6.2144[/list]Mac: v1.0.6.790';
  assert.equal(windowsRelease('12/1 Hotfix', body), '1.0.6.2144');
  for (const title of [
    'Patch notes (experimental)',
    'Update beta',
    'Update deluxe edition',
    'Upcoming patch',
    'Server update',
    'Contest',
  ]) {
    assert.equal(windowsRelease(title, body), undefined);
  }
  for (const contents of [
    'Build 123456',
    'Mac: v1.2.3',
    'Windows: v1.2.3-rc1',
    'Windows: 1.2.3 Windows: 1.3.4',
  ]) {
    assert.equal(windowsRelease('Patch notes', contents), undefined);
  }
});
test('compare only compatible dotted versions numerically', () => {
  assert.equal(compareRelease('1.0.9', '1.0.10'), 'newer');
  assert.equal(compareRelease('v1.0.10', '1.0.10'), 'equal');
  assert.equal(compareRelease('1.1.0', '1.0.10'), 'ahead');
  for (const version of ['1.0', '1.0.0-beta', '123456', undefined])
    assert.equal(compareRelease(version, '1.0.1'), 'unknown');
});
test('a malformed news response does not replace the last successful check', async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('{}');
    await assert.rejects(fetchSteamNews(1), /Steam News/);
  } finally {
    globalThis.fetch = old;
  }
});

import { publisherRelease, latestRelease, readNewsCache, saveNewsCache } from './updates.ts';
test('publisher version rules distinguish default branch from beta and unrelated games', () => {
  assert.equal(
    publisherRelease(1363080, 'Version 0.8.117 gets promoted to the default branch', ''),
    '0.8.117'
  );
  assert.equal(publisherRelease(1363080, 'Beta bugfixes (Version 0.8.117)', ''), undefined);
  assert.equal(publisherRelease(3407390, 'Hotfix #27', '[p]\\[Version: 1.0.246][/p]'), '1.0.246');
  assert.equal(publisherRelease(3407390, 'Update #49', '[p]Version – 1.0.239[/p]'), '1.0.239');
  assert.equal(publisherRelease(3407390, 'Hotfix #27 (experimental)', 'Version: 1.0.246'), undefined);
  assert.equal(publisherRelease(123, 'Hotfix #27', 'Version: 1.0.246'), undefined);
});
test('offline covers and updates use the same most recent numbered release per Steam app', () => {
  const cache = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => cache.get(k), setItem: (k: string, v: string) => cache.set(k, v) },
  });
  const base = { url: 'https://store.steampowered.com', summary: '', title: 'Update' };
  saveNewsCache(
    1,
    [
      { ...base, date: 2, publisherVersion: '1.0.246' },
      { ...base, date: 3 },
      { ...base, date: 1, publisherVersion: '1.0.239' },
    ],
    123
  );
  assert.equal(latestRelease(readNewsCache(1)!.items)?.publisherVersion, '1.0.246');
  assert.equal(readNewsCache(1)?.checked, 123);
  assert.equal(readNewsCache(2), undefined);
  cache.set('steam-news-v2:1', 'bad');
  assert.equal(readNewsCache(1), undefined);
});

test('Dawn of War IV numbered hotfixes are distinct from patch numbers and beta announcements', () => {
  const title = 'Warhammer 40,000: Dawn of War IV – Hotfix Update 1.0.5 ';
  assert.equal(publisherRelease(2272360, title, ''), '1.0.5');
  assert.equal(publisherRelease(2272360, title, 'beta'), undefined);
  assert.equal(publisherRelease(2272360, 'Warhammer 40,000: Dawn of War IV – Patch 1', ''), undefined);
  assert.equal(publisherRelease(12, title, ''), undefined);
  assert.equal(compareRelease('4.1.1.7398727', '4.1.1.7398728'), 'newer');
});

test('skip automatic remote checks only for recent successful snapshots', () => {
  const now = 1800000000000;
  const age = 6 * 3600000;
  for (const checked of [undefined, NaN, 0, now + 1, now - age])
    assert.equal(needsRefresh(checked, now), true);
  assert.equal(needsRefresh(now - age + 1, now), false);
  assert.equal(needsRefresh(now, now), false);
});
