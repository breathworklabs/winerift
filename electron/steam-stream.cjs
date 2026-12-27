const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { steamId } = require('./stream-shares.cjs');
const { identity } = require('./active-session.cjs');
const { gameExe } = require('./steam-launch.cjs');

// A running Steam client is outside the private display. Never send a URI or
// silently fall back to that client for a remote request.
function steamStream({
  load,
  launch,
  sessions,
  guardLaunch,
  configuring,
  changed,
  spawnProcess = spawn,
  identify = identity,
}) {
  const running = new Map();
  async function entries(ids) {
    const { games, clients } = await load();
    const requested = new Set(ids.filter(steamId));
    const results = [];
    for (const game of games) {
      const id = 'steam:' + game.appId;
      if (!requested.has(id)) continue;
      const profile = launch.streamProfile(game);
      if (!profile || !(await gameExe(game, profile.exe).catch(() => null))) continue;
      results.push({
        id,
        name: game.name,
        appId: game.appId,
        clients,
        binding: profile.binding,
        playtimeSeconds:
          sessions.state(game.appId).playSessions?.reduce((total, row) => total + row.seconds, 0) || 0,
      });
    }
    return results;
  }
  function settle() {
    for (const [id, wrapper] of running) {
      if (wrapper.finished && !sessions.busy(wrapper.appId)) {
        running.delete(id);
        changed();
      }
    }
  }
  async function start(entry, permitted) {
    if (!steamId(entry?.id) || !entry.binding || entry.id !== 'steam:' + entry.appId)
      throw Error('Invalid Steam share');
    const { id, appId, binding } = entry;
    const { games, clients } = await load();
    const game = games.find((g) => g.appId === appId);
    if (
      !game ||
      game.playing ||
      running.size ||
      configuring.has(appId) ||
      launch.streamProfile(game)?.binding !== binding
    )
      throw Error('Nie można teraz uruchomić transmisji gry Steam.');
    return guardLaunch(() =>
      sessions.start(game, async () => {
        if (!(await permitted())) throw Error('Gra nie jest już udostępniana.');
        const spec = await launch.directSpec(game, clients, binding);
        // Keep the game and its desktop ReShade preset intact. Only the WineRift
        // Proton prefix is prepared here, never a Steam launch option or tile.
        if (!(await permitted())) throw Error('Gra nie jest już udostępniana.');
        const child = spawnProcess(
          '/usr/bin/python3',
          [path.join(__dirname, 'stream-game.py'), '--controlled', spec.command, ...spec.args],
          { ...spec.options, detached: true, shell: false, stdio: ['pipe', 'ignore', 'ignore'] }
        );
        child.stdin?.on('error', () => {});
        const session = {
          streaming: true,
          appId,
          pid: child.pid,
          requestClose: () => {
            if (child.stdin?.writable) child.stdin.end('q');
          },
        };
        child.once('exit', (code) => {
          session.finished = true;
          session.exitCode = code;
          sessions.launcherEnded(appId);
          settle();
        });
        await once(child, 'spawn');
        if (session.finished) throw Error('Transmisja zakończyła się przed startem gry.');
        running.set(id, session);
        // A force stop may only address this exact Gamescope wrapper's process group.
        session.persisting = identify(child.pid)
          .then((key) => {
            session.key = key;
          })
          .catch(() => {});
        changed();
        return { pid: child.pid };
      })
    );
  }
  return { entries, bindings: launch.bindings, running, start, settle };
}

module.exports = { steamStream };
