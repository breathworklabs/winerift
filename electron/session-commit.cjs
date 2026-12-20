const sessions = require('./active-session.cjs');

function createSessionCommit(save, store = sessions) {
  const pending = new Map();
  const volatile = new Set();

  async function retry(gameId) {
    const entry = pending.get(gameId);
    if (!entry) return;
    const { logFile, startedAt, seconds } = entry;
    // addPlaytime deduplicates by startedAt if we crashed after the commit.
    const total = await save({ gameId, startedAt, seconds });
    pending.delete(gameId);
    volatile.delete(gameId);
    await store.clear(logFile).catch((error) => console.warn(error.message));
    return { id: gameId, recorded: true, seconds, totalSeconds: total, trackingReliable: true };
  }

  async function finish(gameId, { logFile, startedAt }, seconds) {
    pending.set(gameId, { logFile, startedAt, seconds });
    let durable = false;
    try {
      await store.markCompleted(logFile, startedAt, seconds);
      durable = true;
    } catch (error) {
      volatile.add(gameId);
      console.warn('Cannot persist completed session:', error.message);
    }
    try {
      return await retry(gameId);
    } catch (error) {
      console.error('Cannot save playtime:', error.message);
      return {
        id: gameId,
        recorded: false,
        seconds,
        totalSeconds: null,
        trackingReliable: true,
        reason: durable ? 'save-pending' : 'save-memory-only',
      };
    }
  }

  return {
    finish,
    retry,
    outstanding: () =>
      [...pending].map(([id, item]) => ({ id, seconds: item.seconds, volatile: volatile.has(id) })),
    pending: (gameId) => pending.has(gameId),
    restore(gameId, entry) {
      pending.set(gameId, entry);
      return retry(gameId);
    },
  };
}
module.exports = { createSessionCommit };
