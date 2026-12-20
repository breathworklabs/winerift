const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const root = path.join(__dirname, '..');
const vite = spawn(
  process.execPath,
  [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
  { cwd: root, stdio: 'inherit' }
);
let electron;
let stopped = false;
function stop() {
  if (stopped) return;
  stopped = true;
  if (electron) electron.kill();
  vite.kill();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
vite.on('exit', (code) => {
  if (!stopped) {
    stop();
    process.exitCode = code || 1;
  }
});
function connect() {
  if (stopped) return;
  const request = http.get('http://127.0.0.1:5173', (response) => {
    response.resume();
    electron = spawn(require('./electron-path.cjs'), [root], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173' },
    });
    electron.on('exit', () => stop());
  });
  request.on('error', () => setTimeout(connect, 200));
}
connect();
