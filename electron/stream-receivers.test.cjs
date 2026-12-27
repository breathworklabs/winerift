const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { receiverDiscovery } = require('./stream-receivers.cjs');

const host = { version: 1, name: 'Test PC', uuid: '00000000-aaaa-0000-0000-000000000001', appId: 23 };
const other = '00000000-bbbb-0000-0000-000000000002';
const clients = [
  { name: 'TV', uuid: 'secret-a', cert: 'secret-cert', enabled: 'true' },
  { name: 'TV', uuid: 'secret-b', enabled: 'false' },
  { name: ' Mobile\u202E\n  1 ', enabled: true },
  { name: 'Console', enabled: false },
  { name: 'Older laptop' },
  { name: null, enabled: true },
];

const info = (app = 0, id = host.uuid) =>
  new Response(
    '<root status_code="200"><uniqueid>' + id + '</uniqueid><currentgame>' + app + '</currentgame></root>'
  );

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wr-receivers-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const dir = path.join(home, 'profile');
  const configHome = path.join(home, 'xdg');
  const flatpak = path.join(home, '.var/app/dev.lizardbyte.app.Sunshine/config/sunshine');
  const native = path.join(configHome, 'sunshine');
  for (const folder of [dir, flatpak, native]) await fs.mkdir(folder, { recursive: true });
  const config = path.join(dir, 'sunshine.json');
  const state = (folder) => path.join(folder, 'sunshine_state.json');
  const write = (folder, list = clients, uniqueid = host.uuid) =>
    fs.writeFile(
      state(folder),
      JSON.stringify({ password: 'secret', root: { uniqueid, named_devices: list } })
    );
  const calls = [];
  const mock = { response: () => info() };
  const request = (...args) => {
    calls.push(args);
    return mock.response();
  };
  const read = receiverDiscovery({ dir, home, configHome, request });
  const configure = () => fs.writeFile(config, JSON.stringify(host));
  return { native, flatpak, config, configure, write, state, read, calls, mock };
}

test('Moonlight clients are independent of Android and the list never exposes credentials or IDs', async (t) => {
  const { flatpak, configure, write, read, calls, state } = await fixture(t);
  await configure();
  await write(flatpak);
  const before = await fs.readFile(state(flatpak));
  const [a, b] = await Promise.all([read(), read()]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, {
    name: 'Test PC',
    status: 'ready',
    devices: [
      { name: 'TV', enabled: true },
      { name: 'TV', enabled: false },
      { name: 'Mobile 1', enabled: true },
      { name: 'Console', enabled: false },
      { name: 'Older laptop', enabled: true },
      { name: '', enabled: true },
    ],
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'http://127.0.0.1:47989/serverinfo');
  assert.equal(calls[0][1].redirect, 'error');
  assert.ok(calls[0][1].signal instanceof AbortSignal);
  assert.deepEqual(await fs.readFile(state(flatpak)), before);
  await write(flatpak, '');
  assert.deepEqual((await read()).devices, []);
  await write(flatpak, [{ name: 'New phone' }]);
  assert.deepEqual((await read()).devices, [{ name: 'New phone', enabled: true }]);
});

test('Discovery uses only the matching host and never combines different Sunshine profiles', async (t) => {
  const { flatpak, native, configure, write, read, calls } = await fixture(t);
  assert.deepEqual(await read(), { name: '', status: 'unconfigured', devices: null });
  await write(flatpak, [{ name: 'A' }], other);
  assert.deepEqual(await read(), {
    name: '',
    status: 'unconfigured',
    devices: [{ name: 'A', enabled: true }],
  });
  await write(native, [{ name: 'B' }], host.uuid.toUpperCase());
  assert.equal((await read()).devices, null);
  await configure();
  assert.equal(calls.length, 0);
  assert.deepEqual(await read(), {
    name: 'Test PC',
    status: 'ready',
    devices: [{ name: 'B', enabled: true }],
  });
  await write(native, [{ name: 'C' }], other);
  assert.deepEqual(await read(), { name: 'Test PC', status: 'mismatch', devices: null });
  assert.equal(calls.length, 1);
});

test('Missing, malformed and unsafe files do not look like empty pairings or leak raw errors', async (t) => {
  const { native, state, configure, config, write, read, calls } = await fixture(t);
  await fs.writeFile(config, '{"password":"secret"');
  assert.deepEqual(await read(), { name: '', status: 'invalid', devices: null });
  await configure();
  const unavailable = { name: 'Test PC', status: 'unavailable', devices: null };
  assert.deepEqual(await read(), unavailable);
  await write(native, { invalid: 'secret' });
  assert.deepEqual(await read(), unavailable);
  await fs.writeFile(state(native), '{"secret":"secret"');
  assert.deepEqual(await read(), unavailable);
  await fs.truncate(state(native), 4 * 1024 * 1024 + 1);
  assert.deepEqual(await read(), unavailable);
  await fs.rename(state(native), state(native) + '.save');
  await fs.symlink(state(native) + '.save', state(native));
  assert.deepEqual(await read(), unavailable);
  assert.equal(calls.length, 0);
});

test('Host state is independent from the paired client list, including suspended sessions', async (t) => {
  const { flatpak, configure, write, read, mock, calls } = await fixture(t);
  await configure();
  await write(flatpak, [{ name: 'Device' }]);
  const apps = path.join(flatpak, 'apps.json');
  await fs.writeFile(apps, '{"apps":[]}');
  assert.equal((await read()).status, 'missing');
  assert.equal(calls.length, 0);
  await fs.writeFile(apps, '{"apps":[{"name":"WineRift"}]}');
  for (const [response, status] of [
    [() => info(host.appId), 'open'],
    [() => info(99), 'busy'],
    [() => info(0, other), 'mismatch'],
    [() => new Response('not Sunshine'), 'offline'],
    [() => new Response(null, { status: 503 }), 'offline'],
    [() => new Response('x'.repeat(17000)), 'offline'],
    [() => Promise.reject(Error('private')), 'offline'],
    [() => info(), 'ready'],
  ]) {
    mock.response = response;
    assert.deepEqual(await read(), { name: 'Test PC', status, devices: [{ name: 'Device', enabled: true }] });
  }
});
