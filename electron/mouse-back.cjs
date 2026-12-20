/** Forward OS-level browser Back/Forward commands to the renderer SPA. */
function bindElectronMouseNavigation(window, channel = 'navigation:mouse') {
  const listener = (event, command) => {
    const direction = command === 'browser-back' ? 'back' : command === 'browser-forward' ? 'forward' : null;
    if (!direction) return;
    event.preventDefault();
    if (!window.isDestroyed() && !window.webContents.isDestroyed())
      window.webContents.send(channel, direction);
  };
  window.on('app-command', listener);
  return () => window.removeListener('app-command', listener);
}
function bindElectronMouseBack(window, channel = 'navigation:mouse') {
  return bindElectronMouseNavigation(window, channel);
}
module.exports = { bindElectronMouseNavigation, bindElectronMouseBack };
