const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { bindElectronMouseNavigation } = require('./mouse-back.cjs');

test('forwards back and forward app commands and prevents Chromium native navigation', () => {
  const win = new EventEmitter();
  const sent = [];
  win.isDestroyed = () => false;
  win.webContents = { isDestroyed: () => false, send: (...args) => sent.push(args) };
  const unbind = bindElectronMouseNavigation(win);
  let prevented = 0;
  win.emit('app-command', { preventDefault: () => prevented++ }, 'browser-forward');
  win.emit('app-command', { preventDefault: () => prevented++ }, 'browser-back');
  win.emit('app-command', { preventDefault: () => prevented++ }, 'unknown');

  assert.equal(prevented, 2);
  assert.deepEqual(sent, [
    ['navigation:mouse', 'forward'],
    ['navigation:mouse', 'back'],
  ]);

  unbind();
  win.emit('app-command', { preventDefault: () => prevented++ }, 'browser-back');
  assert.equal(sent.length, 2);
});

test('ignores a destroyed window or webContents', () => {
  const win = new EventEmitter();
  const sent = [];
  win.isDestroyed = () => true;
  win.webContents = { isDestroyed: () => false, send: (...args) => sent.push(args) };
  bindElectronMouseNavigation(win);
  let prevented = 0;
  win.emit('app-command', { preventDefault: () => prevented++ }, 'browser-forward');
  assert.deepEqual(sent, []);
  assert.equal(prevented, 1);
});
