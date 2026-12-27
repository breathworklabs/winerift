const { validId } = require('./steam-local.cjs');
const { playStore } = require('./steam-play-store.cjs');
const { findGameProcess } = require('./steam-process.cjs');
const { elapsedSeconds } = require('./playtime.cjs');

function sessionsOf(value) {
  return Array.isArray(value?.sessions)
    ? value.sessions
        .filter(
          (s) =>
            Number.isSafeInteger(s?.startedAt) &&
            s.startedAt > 0 &&
            Number.isSafeInteger(s.seconds) &&
            s.seconds >= 2
        )
        .map(({ startedAt, seconds }) => ({ startedAt, seconds }))
    : [];
}

function createSteamSessions({
  directory,
  uiText,
  changed,
  idle = () => {},
  find = findGameProcess,
  store = playStore(directory, 'steam-sessions.json'),
  now = Date.now,
  interval = 1000,
  timeout = 120000,
  grace = 4000,
  checkpoint = 10000,
  schedule = setTimeout,
}) {
  const active = new Map(),
    issues = new Map();
  let stopped = false;
  const busy = (id) => (id === undefined ? active.size !== 0 : active.has(id));
  function state(id) {
    const session = active.get(id);
    const rows = sessionsOf(store.get(id));
    return {
      ...(rows.length ? { playSessions: rows } : {}),
      ...(session ? { tracking: session.phase } : {}),
      ...(session?.startedAt && session.phase === 'running'
        ? {
            sessionStartedAt: session.startedAt,
            sessionLastSeen: session.missing || session.uncertain ? session.last : undefined,
          }
        : {}),
      ...(issues.has(id) ? { timerIssue: issues.get(id) } : {}),
    };
  }
  function issue(id, value) {
    if (issues.get(id) === value) return;
    if (value) issues.set(id, value);
    else issues.delete(id);
    changed();
  }
  function close(id, reason) {
    clearTimeout(active.get(id)?.timer);
    active.delete(id);
    if (reason) issues.set(id, reason);
    else issues.delete(id);
    changed();
    idle();
  }
  function later(s, ms = interval) {
    if (stopped || active.get(s.id) !== s) return;
    s.timer = schedule(() => poll(s), ms);
    s.timer.unref?.();
  }
  async function finish(s) {
    if (s.phase !== 'saving') {
      s.phase = 'saving';
      changed();
    }
    const { id, startedAt, last } = s;
    const seconds = elapsedSeconds(startedAt, last);
    try {
      await store.update(id, (prior) => {
        const sessions = sessionsOf(prior);
        if (seconds >= 2 && !sessions.some((row) => row.startedAt === startedAt))
          sessions.push({ startedAt, seconds });
        return { sessions };
      });
      close(id);
    } catch {
      issue(id, 'write');
      later(s, 5000);
    }
  }
  async function poll(s) {
    if (stopped || active.get(s.id) !== s) return;
    if (s.phase === 'saving') return finish(s);
    let found;
    try {
      found = await find(s.install, s.process);
    } catch {
      if (stopped || active.get(s.id) !== s) return;
      if (++s.failures >= 3) {
        s.uncertain = true;
        issue(s.id, 'tracking');
      }
      if (!s.startedAt && now() - s.requestedAt >= timeout) return close(s.id, 'tracking');
      return later(s);
    }
    if (stopped || active.get(s.id) !== s) return;
    s.failures = 0;
    s.uncertain = false;
    if (issues.get(s.id) === 'tracking') issue(s.id);
    const at = now();
    if (!found) {
      if (!s.startedAt) {
        if (at - s.requestedAt >= timeout) return close(s.id, 'unconfirmed');
      } else {
        if (!s.missing) {
          s.missing = true;
          changed();
        }
        if (s.ended || at - s.last >= grace) return finish(s);
      }
      return later(s);
    }
    const first = !s.startedAt;
    // A later launch of the same title must not claim a long, unobserved gap.
    if (!first && s.process?.key !== found.key && at - s.last >= grace) return finish(s);
    if (first) {
      s.startedAt = at;
      s.phase = 'running';
    }
    const save =
      first || s.process?.key !== found.key || s.process?.pid !== found.pid || at - s.persisted >= checkpoint;
    s.process = found;
    s.last = at;
    if (first || s.missing) {
      s.missing = false;
      changed();
    }
    if (save) {
      const progress = { startedAt: s.startedAt, last: at, process: found };
      try {
        await store.update(s.id, (prior) => ({ sessions: sessionsOf(prior), active: progress }));
        s.persisted = at;
        issue(s.id);
      } catch {
        issue(s.id, 'write');
      }
    }
    later(s);
  }
  async function start(game, launch) {
    const { appId: id, install } = game;
    if (stopped || busy(id) || game.playing)
      throw Error(
        uiText(
          'Gra jest już uruchomiona lub trwa jej uruchamianie.',
          'The game is already running or starting.'
        )
      );
    const s = { id, install, requestedAt: now(), phase: 'starting', failures: 0, persisted: 0 };
    active.set(id, s);
    issues.delete(id);
    changed();
    try {
      if (await find(install))
        throw Error(uiText('Ta gra jest już uruchomiona.', 'This game is already running.'));
      const result = await launch();
      later(s, 100);
      return result;
    } catch (e) {
      close(id);
      throw e;
    }
  }
  async function recover(games) {
    await store.ready();
    for (const id of store.ids().filter(validId)) {
      const record = store.get(id)?.active;
      if (!record || busy(id)) continue;
      const { startedAt, last, process: proc } = record;
      if (
        !Number.isSafeInteger(startedAt) ||
        startedAt <= 0 ||
        !Number.isSafeInteger(last) ||
        last < startedAt ||
        last > now() ||
        !Number.isSafeInteger(proc?.pid) ||
        proc.pid <= 1 ||
        typeof proc.key !== 'string'
      )
        continue;
      const install = games.find((g) => g.appId === id)?.install;
      const s = {
        id,
        install,
        phase: 'running',
        startedAt,
        last,
        persisted: last,
        process: proc,
        failures: 0,
      };
      active.set(id, s);
      let current;
      try {
        if (install) current = await find(install, proc);
      } catch {
        issue(id, 'tracking');
      }
      // Only the original PID, boot ID and kernel start tick can bridge a restart.
      // A different process must never turn time spent outside the app into a session.
      if (current?.pid === proc.pid && current.key === proc.key) {
        changed();
        later(s, 0);
      } else await finish(s);
    }
  }
  function launcherEnded(id) {
    const session = active.get(id);
    if (!session) return;
    if (session.phase === 'starting') return close(id, 'unconfirmed');
    if (session.phase === 'running') session.ended = true;
  }
  function stop() {
    stopped = true;
    for (const s of active.values()) clearTimeout(s.timer);
  }
  return { start, recover, busy, state, stop, launcherEnded };
}
module.exports = { createSteamSessions };
