const fs = require('node:fs/promises');
const path = require('node:path');

function createWizardSessions(file) {
  let queue = Promise.resolve();
  const serialize = (task) => {
    const result = queue.then(task);
    queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  };
  async function read() {
    try {
      const data = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!data || data.version !== 1 || !Array.isArray(data.sessions))
        throw new Error('Nieprawidłowy rejestr instalacji.');
      const ids = new Set();
      for (const session of data.sessions) {
        if (
          !session ||
          typeof session.contextId !== 'string' ||
          !session.contextId ||
          ids.has(session.contextId) ||
          typeof session.name !== 'string' ||
          typeof session.gameDir !== 'string' ||
          !path.isAbsolute(session.gameDir) ||
          !['wine', 'proton'].includes(session.runtimeKind) ||
          typeof session.network !== 'boolean' ||
          !['ready', 'running', 'interrupted', 'saved'].includes(session.stage)
        ) {
          throw new Error('Nieprawidłowy rejestr instalacji.');
        }
        ids.add(session.contextId);
      }
      return data.sessions;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Error(`Nie można odczytać rejestru instalacji: ${error.message}`, { cause: error });
    }
  }
  async function write(sessions) {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ version: 1, sessions }, null, 2), { mode: 0o600, flush: true });
    await fs.rename(temp, file);
  }
  return {
    list: () => serialize(read),
    get: (id) => serialize(async () => (await read()).find((item) => item.contextId === id) || null),
    put: (item) =>
      serialize(async () => {
        const sessions = await read();
        const index = sessions.findIndex((existing) => existing.contextId === item.contextId);
        if (index < 0) sessions.push(item);
        else sessions[index] = item;
        await write(sessions);
        return item;
      }),
    remove: (id) =>
      serialize(async () => {
        const sessions = await read();
        await write(sessions.filter((item) => item.contextId !== id));
      }),
    recover: () =>
      serialize(async () => {
        const sessions = await read();
        let changed = false;
        for (const session of sessions)
          if (session.stage === 'running') {
            session.stage = 'interrupted';
            session.error =
              'Aplikacja została zamknięta podczas instalacji. Sprawdź log przed ponownym uruchomieniem instalatora.';
            changed = true;
          }
        if (changed) await write(sessions);
        return sessions;
      }),
  };
}

module.exports = { createWizardSessions };
