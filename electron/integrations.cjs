const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const keys = ['metadata', 'images', 'news', 'hltb', 'cache'];
const defaults = Object.fromEntries(keys.map((k) => [k, false]));
function integrations(dir, request = globalThis.fetch, interval = 400, restricted = false) {
  const file = path.join(dir, 'integrations.json');
  const cacheRoot = path.join(dir, 'image-cache');
  let settings = { ...defaults, configured: false };
  function parse(value) {
    if (!keys.every((k) => typeof value?.[k] === 'boolean')) throw Error('Invalid preferences');
    return { ...Object.fromEntries(keys.map((k) => [k, value[k]])), configured: true };
  }
  if (restricted) settings = { ...defaults, configured: true, restricted: true };
  else
    try {
      settings = parse(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      /* Offline until configured. */
    }
  let controller = new AbortController();
  const active = new Map(),
    next = new Map();
  function stop() {
    controller.abort();
    controller = new AbortController();
    active.clear();
  }
  function save(value) {
    if (restricted) throw Error('Integration disabled');
    const prefs = parse(value);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.' + require('node:crypto').randomUUID();
    fs.writeFileSync(tmp, JSON.stringify(prefs), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
    stop();
    settings = prefs;
    return settings;
  }
  function run(service, id, work) {
    if (!keys.includes(service) || service === 'cache' || !settings[service])
      return Promise.reject(Error('Integration disabled'));
    const key = JSON.stringify([service, id]);
    if (active.has(key)) return active.get(key);
    const { signal } = controller;
    async function limited(url, init = {}) {
      signal.throwIfAborted();
      const wait = (next.get(service) || 0) - Date.now();
      if (wait > 60000) throw Error('Retry later');
      if (wait > 0) await delay(wait, undefined, { signal });
      signal.throwIfAborted();
      if (next.get(service) > Date.now()) return limited(url, init);
      next.set(service, Date.now() + interval);
      const response = await request(url, {
        ...init,
        redirect: init.redirect || 'error',
        signal: init.signal ? AbortSignal.any([signal, init.signal]) : signal,
      });
      const retry = response.headers.get('retry-after');
      if (retry) {
        const until = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
        if (until > next.get(service)) next.set(service, until);
      }
      return response;
    }
    const task = Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return work(limited, settings.cache, signal);
      })
      .then((result) => {
        signal.throwIfAborted();
        return result;
      })
      .finally(() => {
        if (active.get(key) === task) active.delete(key);
      });
    active.set(key, task);
    return task;
  }
  async function clear() {
    const tasks = [...active.values()];
    stop();
    await Promise.allSettled(tasks);
    await fs.promises.rm(cacheRoot, { force: true, recursive: true });
  }
  return { get: () => settings, save, run, clear, cacheRoot };
}
module.exports = { integrations };
