import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initial,
  initialShelves,
  selectEntries,
  catalog,
  gray,
  sourceCounts,
  installed,
  loadView,
  loadShelves,
  toggle,
  driveOf,
} from './model.ts';
import type { ViewState, SteamGame, Shelves } from './types.ts';
import { sortModes } from '../librarySort.ts';
import { measuredSeconds, statisticsGame, rankedBySteam, reportedBySteam } from './steamTime.ts';

const shelves: Shelves = {
  stars: [8, 13],
  collections: [
    { name: 'Solo', id: 'collection-1', ids: ['wine-A', 'steam:8'], color: '#63e3da', symbol: 'folder' },
    { name: 'Co-op', id: 'collection-2', ids: ['steam:8', 'steam:9'], color: '#ff98bb', symbol: 'heart' },
  ],
};
const context = {
  stars: shelves.stars,
  shared: new Set(['wine-A']),
  offline: { 'wine-B': 'gone' },
  playing: {},
  launches: { 'wine-A': 50 },
  updates: {},
  sizes: { 'wine-A': 200 },
  facts: { 'wine-A': { mods: true, reshade: true } },
};
const local = [
  {
    id: 'wine-A',
    name: 'Żółw',
    steam: { name: 'Żółw', appId: 8, headerImage: '', steamUrl: '', steamDbUrl: '' },
    installDir: '/media/me/Drive/games/x',
    runtimeKind: 'wine' as const,
    playtimeSeconds: 0,
  },
  { id: 'wine-B', name: 'Other' },
];
const steam: SteamGame[] = [
  { appId: 8, name: 'Żółw', state: 'available', playtimeSeconds: 300 },
  {
    appId: 9,
    name: 'Something',
    state: 'installed',
    library: '/home/me/.local/share/Steam',
    lastPlayed: 90,
    runtime: 'proton',
    bytes: 100,
    playing: true,
  },
  { appId: 10, name: 'Update', state: 'update', playtimeSeconds: 7200 },
  { appId: 11, name: 'Installing', state: 'installing', playtimeSeconds: 36000 },
  { appId: 12, name: 'Updating', state: 'updating', playtimeSeconds: 180001 },
  { appId: 13, name: 'Offline', state: 'unavailable' },
];
const games = catalog(local, steam, context);
const view = (overrides: Partial<ViewState> = {}) =>
  selectEntries(games, { ...initial, ...overrides }, shelves, 'pl');
const ids = (overrides: Partial<ViewState> = {}) => view(overrides).rows.map((g) => g.id);
test('size sorting of available Steam titles uses the larger edition without counting it as installed', () => {
  const games = catalog(
    [],
    [
      { appId: 1, name: 'A', state: 'available' },
      {
        appId: 2,
        name: 'B',
        state: 'available',
        previousInstall: { bytes: 170, checked: Date.now() },
      },
      {
        appId: 3,
        name: 'C',
        state: 'available',
        installSizes: { windows: { disk: 140 }, linux: { disk: 190 } },
      },
    ],
    context
  );
  const { rows, counts } = selectEntries(
    games,
    { ...initial, quick: 'available', sort: 'disk' },
    shelves,
    'pl'
  );
  assert.deepEqual(
    rows.map((g) => g.id),
    ['steam:3', 'steam:2', 'steam:1']
  );
  assert.ok(rows.every((g) => g.bytes === undefined));
  assert.equal(counts.installed, 0);
});
test('Wine matches stay separate from games with the same Steam ID, gray is for uninstalled only', () => {
  assert.deepEqual(sourceCounts(games), {
    installed: 4,
    wine: { installed: 1, total: 2 },
    steam: { installed: 3, total: 6 },
    gog: { installed: 0, total: 0 },
    epic: { installed: 0, total: 0 },
  });
  assert.deepEqual(view().counts, { all: 8, installed: 4, available: 2, updates: 2 });
  assert.equal(view({ page: 'wine' }).total, 2);
  assert.equal(view({ page: 'steam' }).total, 6);
  assert.deepEqual(ids({ query: '  zolw ' }), ['wine-A', 'steam:8']);
  assert.deepEqual(ids({ page: 'favorites' }), ['steam:8', 'steam:13']);
  assert.deepEqual(ids({ page: 'recent', sort: 'za' }), ['steam:9', 'wine-A']);
  assert.deepEqual(ids({ page: 'collection-1' }), ['wine-A', 'steam:8']);
  assert.deepEqual(ids({ page: 'collection-2' }), ['steam:9', 'steam:8']);
  assert.deepEqual(ids({ quick: 'available' }), ['steam:11', 'steam:8']);
  for (const g of games) {
    assert.equal(gray(g), ['steam:8', 'steam:11'].includes(g.id));
    assert.equal(installed(g), ['wine-A', 'steam:9', 'steam:10', 'steam:12'].includes(g.id));
  }
});
test('Steam updates stay visible during transfer and never include Wine release news or first installs', () => {
  const quick = 'updates';
  assert.deepEqual(ids({ quick }).sort(), ['steam:10', 'steam:12']);
  assert.deepEqual(ids({ quick, page: 'steam', query: 'Updating' }), ['steam:12']);
  assert.deepEqual(ids({ quick, filters: { status: ['downloading'] } }), ['steam:12']);
  assert.equal(view({ quick, filters: { source: ['wine'] } }).counts.updates, 0);
  const mixed = catalog(local, [{ ...steam[2], state: 'installed' }], {
    ...context,
    updates: { 'wine-A': '1 → 2' },
  });
  assert.equal(mixed[0].state, 'update');
  assert.equal(mixed[0].versionChange, '1 → 2');
  assert.equal(selectEntries(mixed, { ...initial, quick }, shelves, 'pl').rows.length, 0);
  assert.equal(loadView(JSON.stringify({ page: 'steam', quick }), shelves, null).quick, quick);
  assert.equal(loadView(JSON.stringify({ page: 'wine', quick }), shelves, null).quick, 'all');
});
test('OR within groups, AND between groups, status, disk and unknown playtime', () => {
  assert.deepEqual(ids({ filters: { source: ['steam'], status: ['update', 'playing'] } }), [
    'steam:9',
    'steam:10',
  ]);
  assert.deepEqual(ids({ filters: { status: ['downloading'] } }), ['steam:12', 'steam:11']);
  assert.deepEqual(ids({ filters: { feature: ['shared', 'favorite'], runtime: ['wine'] } }), ['wine-A']);
  for (const f of ['reshade', 'mods']) assert.deepEqual(ids({ filters: { feature: [f] } }), ['wine-A']);
  assert.deepEqual(ids({ filters: { drive: ['/'] } }), ['steam:9']);
  assert.deepEqual(ids({ filters: { runtime: ['proton'] } }), ['steam:9']);
  assert.deepEqual(ids({ page: 'steam', filters: { time: ['never'] } }), []);
  assert.deepEqual(ids({ page: 'steam', filters: { time: ['short', 'medium', 'long', 'longest'] } }).sort(), [
    'steam:10',
    'steam:11',
    'steam:12',
    'steam:8',
  ]);
  assert.deepEqual(ids({ page: 'wine', quick: 'available' }), []);
  assert.deepEqual(ids({ filters: { collection: ['collection-1', 'collection-2'], source: ['steam'] } }), [
    'steam:9',
    'steam:8',
  ]);
  assert.equal(ids({ filters: { collection: ['none'] } }).length, 5);
  assert.equal(driveOf('/media/me/Other Drive/lib'), '/media/me/Other Drive');
  assert.equal(driveOf('/run/media/me/Data/lib'), '/run/media/me/Data');
  assert.equal(driveOf('/mnt/Fast/lib'), '/mnt/Fast');
  assert.equal(driveOf('test'), undefined);
  assert.deepEqual(toggle(toggle({}, 'status', 'playing'), 'status', 'playing'), {});
});
test('Steam feature filters use the selected Retroid games and detected ReShade installations', () => {
  const entries = catalog(local, [steam[0], { ...steam[1], reshade: true }, steam[2]], {
    ...context,
    shared: new Set(['wine-A', 'steam:10']),
  });
  const selection = (feature: string[]) =>
    selectEntries(entries, { ...initial, page: 'steam', filters: { feature } }, shelves, 'pl').rows.map(
      (row) => row.id
    );
  assert.deepEqual(selection(['shared']), ['steam:10']);
  assert.deepEqual(selection(['reshade']), ['steam:9']);
  assert.deepEqual(selection(['shared', 'reshade']).sort(), ['steam:10', 'steam:9']);
});
test('Steam reports and local sessions are independent even during a running or interrupted game', () => {
  const playing = {
    ...steam[1],
    playtimeSeconds: 600,
    playSessions: [{ startedAt: 100, seconds: 120 }],
    sessionStartedAt: 200000,
  };
  const entries = catalog(local, [steam[0], playing], context);
  const entry = entries.find((g) => g.id === 'steam:9')!;
  assert.equal(measuredSeconds(playing), 120);
  assert.equal(measuredSeconds(playing, 211999), 131);
  assert.equal(measuredSeconds({ ...playing, sessionLastSeen: 204000 }, 211999), 124);
  assert.equal(measuredSeconds(playing, 199000), 120);
  assert.equal(statisticsGame(entry).playtimeSeconds, 120);
  assert.deepEqual(statisticsGame(entry).playSessions, playing.playSessions);
  assert.equal(reportedBySteam(entries), 900);
  assert.deepEqual(
    rankedBySteam(entries).map((g) => g.seconds),
    [600, 300]
  );
  assert.equal(reportedBySteam(catalog(local, [steam[1]], context)), undefined);
  assert.equal(reportedBySteam(catalog(local, [{ ...steam[1], playtimeSeconds: 0 }], context)), 0);
});
test('sorting uses real metrics and stable names without modifying the data', () => {
  const before = JSON.stringify(games);
  assert.equal(ids({ sort: 'playtime' })[0], 'steam:12');
  assert.equal(ids({ sort: 'shortest' })[0], 'wine-A');
  assert.equal(ids({ sort: 'recent' })[0], 'steam:9');
  assert.equal(ids({ sort: 'updates' })[0], 'steam:10');
  assert.deepEqual(ids({ sort: 'disk' }).slice(0, 2), ['wine-A', 'steam:9']);
  assert.equal(ids({ sort: 'az' })[0], 'steam:11');
  assert.equal(ids({ sort: 'za' })[0], 'wine-A');
  assert.equal(JSON.stringify(games), before);
});
test('display and collection persistence validate input and do not store user queries', () => {
  const v: ViewState = {
    ...initial,
    page: 'collection-2',
    size: 2,
    quick: 'installed',
    sort: 'disk',
    mode: 'list',
    filters: { runtime: ['proton'] },
    query: 'secret',
  };
  assert.deepEqual(loadView(JSON.stringify(v), shelves, null), { ...v, query: '' });
  assert.deepEqual(loadView('{', shelves, null), initial);
  assert.equal(loadView(JSON.stringify(v), initialShelves, null).page, 'all');
  assert.deepEqual(loadShelves(JSON.stringify(shelves)), shelves);
  for (const raw of [
    '{',
    '{}',
    '{"collections":[],"stars":[0]}',
    JSON.stringify({ ...shelves, collections: Array(2).fill(shelves.collections[0]) }),
  ])
    assert.throws(() => loadShelves(raw));
});
for (const count of [50, 500, 5000]) {
  test(
    'catalog handles ' + count + ' games with natural sorting, search, quick filters and all orders',
    () => {
      const many = catalog(
        [],
        Array.from({ length: count }, (_, i) => ({
          appId: i + 1,
          name: 'Game ' + (count - i),
          state: i % 2 ? 'available' : 'installed',
        })),
        context
      );
      for (const sort of sortModes) {
        const { rows, counts } = selectEntries(many, { ...initial, sort }, initialShelves, 'en');
        assert.equal(rows.length, count);
        assert.deepEqual(counts, { all: count, installed: count / 2, available: count / 2, updates: 0 });
        if (sort === 'az') assert.equal(rows[1].name, 'Game 2');
        if (sort === 'za') assert.equal(rows[0].name, 'Game ' + count);
      }
      assert.equal(
        selectEntries(many, { ...initial, query: 'Game ' + count }, initialShelves, 'pl').rows.length,
        1
      );
    }
  );
}

test('5000 store products keep source, membership and stable identity across install, updates and disconnect', () => {
  const products = Array.from({ length: 5000 }, (_, i) => ({
    id: 'p-' + i,
    name: 'Orbit',
    key: String(i + 1),
    store: i % 2 ? ('epic' as const) : ('gog' as const),
    version: '2',
  }));
  const game = { id: 'p-0', name: 'Orbit', store: { ...products[0], version: '1' }, playtimeSeconds: 12 };
  const entries = catalog([...local, game], steam, { ...context, products, storeStars: ['p-1'] });
  assert.deepEqual(sourceCounts(entries).gog, { installed: 1, total: 2500 });
  assert.deepEqual(sourceCounts(entries).epic, { installed: 0, total: 2500 });
  assert.equal(sourceCounts(entries).installed, 5);
  assert.equal(entries.length, 5000 + local.length + steam.length);
  const gog = selectEntries(entries, { ...initial, page: 'gog' }, shelves, 'pl');
  assert.equal(gog.rows.find((entry) => entry.id === 'p-0')?.versionChange, '1 → 2');
  assert.deepEqual(gog.counts, { all: 2500, installed: 1, available: 2499, updates: 1 });
  assert.equal(entries.find((e) => e.id === 'p-1')?.favorite, true);
  assert.equal(selectEntries(entries, { ...initial, page: 'wine' }, shelves, 'pl').rows.length, local.length);
  assert.equal(
    selectEntries(entries, { ...initial, filters: { source: ['epic'] } }, shelves, 'pl').rows.length,
    2500
  );
  assert.equal(catalog([game], [], context)[0].playtimeSeconds, 12);
  assert.equal(loadView('{"page":"gog"}', shelves, null).page, 'gog');
});
