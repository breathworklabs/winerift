function spawnWithHandlers(spawn, command, args, options, { onError, onExit }) {
  const child = spawn(command, args, options);
  // Attach both handlers in the same synchronous turn as spawn. In particular,
  // callers must not await log/descriptor cleanup before observing ENOENT.
  child.once('error', onError);
  child.once('exit', onExit);
  return child;
}
module.exports = { spawnWithHandlers };
