const fs = require('node:fs/promises');
const path = require('node:path');
const { readHost } = require('./stream-catalog.cjs');

// Sunshine's state also holds credentials and client certificates. Parse it only here.
// Never forward the source, an unfiltered record or a JSON parser error over IPC.
async function readLocal(file) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const handle = await fs.open(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw Error('Invalid Sunshine file');
    return JSON.parse(await handle.readFile('utf8'));
  } finally {
    await handle.close();
  }
}

function displayName(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

async function readProfile(folder) {
  const { root } = await readLocal(path.join(folder, 'sunshine_state.json'));
  if (typeof root?.uniqueid !== 'string' || !root.uniqueid) throw Error('Invalid Sunshine profile');
  // An empty array can be serialized as an empty string by Sunshine.
  const list = root.named_devices === '' ? [] : (root.named_devices ?? []);
  if (!Array.isArray(list)) throw Error('Invalid Sunshine pairings');
  const devices = list.map((client) => {
    if (!client || typeof client !== 'object' || Array.isArray(client)) throw Error('Invalid pairing');
    // Earlier Sunshine releases did not store an enabled flag.
    const enabled = client.enabled === undefined || client.enabled === true || client.enabled === 'true';
    return { name: displayName(client.name), enabled };
  });
  return { id: root.uniqueid.toLowerCase(), devices };
}

async function hostStatus(host, request) {
  try {
    const response = await request('http://127.0.0.1:47989/serverinfo', {
      redirect: 'error',
      signal: AbortSignal.timeout(1000),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return 'offline';
    }
    let xml = '';
    for await (const chunk of response.body) {
      if (xml.length + chunk.length > 16384) return 'offline';
      xml += Buffer.from(chunk).toString('latin1');
    }
    const id = /<uniqueid>([a-f0-9-]+)<\/uniqueid>/i.exec(xml)?.[1];
    const game = /<currentgame>(\d+)<\/currentgame>/.exec(xml)?.[1];
    if (!id || !game || !/<root\s[^>]*\bstatus_code="200"/.test(xml)) return 'offline';
    if (id.toLowerCase() !== host.uuid.toLowerCase()) return 'mismatch';
    // A suspended session can also have a nonzero game. It never proves client presence.
    return game === '0' ? 'ready' : Number(game) === host.appId ? 'open' : 'busy';
  } catch {
    return 'offline';
  }
}

function receiverDiscovery({ dir, home, configHome, request = fetch }) {
  const folders = [
    path.join(home, '.var/app/dev.lizardbyte.app.Sunshine/config/sunshine'),
    path.join(configHome || path.join(home, '.config'), 'sunshine'),
  ];
  async function discover() {
    const host = await readHost(dir);
    const name = displayName(host?.name);
    const profiles = [];
    let unreadable = false;
    for (const folder of new Set(folders)) {
      try {
        const profile = await readProfile(folder);
        if (host && profile.id === host.uuid.toLowerCase()) {
          const apps = await readLocal(path.join(folder, 'apps.json')).catch(() => null);
          const missing = Array.isArray(apps?.apps) && !apps.apps.some((app) => app?.name === 'WineRift');
          const status = missing ? 'missing' : await hostStatus(host, request);
          return { name, status, devices: profile.devices };
        }
        profiles.push(profile);
      } catch (error) {
        if (error.code !== 'ENOENT') unreadable = true;
      }
    }
    // A single local Sunshine installation can already have clients before WineRift setup.
    // Never mix clients from different hosts or query an unconfigured server.
    if (!host)
      return { name, status: 'unconfigured', devices: profiles.length === 1 ? profiles[0].devices : null };
    return { name, status: profiles.length && !unreadable ? 'mismatch' : 'unavailable', devices: null };
  }
  let pending;
  return () => {
    pending ??= discover()
      .catch(() => ({ name: '', status: 'invalid', devices: null }))
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}

module.exports = { receiverDiscovery };
