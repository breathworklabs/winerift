const { spawnSync } = require('node:child_process');

// xvfb-run sets DISPLAY, but Electron can still prefer the desktop's Wayland socket.
module.exports = function smokeDisplay() {
  delete process.env.WAYLAND_DISPLAY;
  delete process.env.WAYLAND_SOCKET;
  delete process.env.DBUS_SESSION_BUS_ADDRESS;
  process.env.XDG_SESSION_TYPE = 'x11';
  process.env.GDK_BACKEND = 'x11';
  if (!process.env.DISPLAY || !process.env.XAUTHORITY?.includes('xvfb-run.')) {
    if (process.env.WINERIFT_XVFB_CHILD) throw Error('Failed to set up the test display');
    const child = spawnSync('xvfb-run', ['-a', process.execPath, ...process.argv.slice(1)], {
      env: { ...process.env, WINERIFT_XVFB_CHILD: '1' },
      stdio: 'inherit',
    });
    if (child.error) throw child.error;
    process.exit(child.status ?? 1);
  }
  return ['--ozone-platform=x11', '--no-sandbox', '--disable-gpu'];
};
