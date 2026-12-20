const fs = require('node:fs');
const path = require('node:path');
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
function fitWindow(state, areas, primary) {
  const { x, y, width, height, maximized } = state || {};
  const positioned = [x, y, width, height].every(Number.isSafeInteger) && width > 0 && height > 0;
  const display =
    positioned &&
    areas.find(
      (area) =>
        x + width / 2 >= area.x &&
        x + width / 2 < area.x + area.width &&
        y + height / 2 >= area.y &&
        y + height / 2 < area.y + area.height
    );
  const area = display || primary;
  const w = Math.min(area.width, positioned ? Math.max(640, width) : 1439);
  const h = Math.min(area.height, positioned ? Math.max(500, height) : 970);
  return {
    bounds: {
      width: w,
      height: h,
      x: display ? clamp(x, area.x, area.x + area.width - w) : area.x + Math.floor((area.width - w) / 2),
      y: display ? clamp(y, area.y, area.y + area.height - h) : area.y + Math.floor((area.height - h) / 2),
    },
    maximized: positioned && maximized === true,
  };
}
function windowState(app, screen) {
  const file = path.join(app.getPath('userData'), 'window-state.json');
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(error.message);
  }
  const { bounds, maximized } = fitWindow(
    state,
    screen.getAllDisplays().map((d) => d.workArea),
    screen.getPrimaryDisplay().workArea
  );
  return {
    bounds,
    track(win) {
      if (maximized) win.maximize();
      let snapshot;
      win.on('close', () => {
        snapshot = { ...win.getNormalBounds(), maximized: win.isMaximized() };
      });
      win.once('closed', () => {
        if (!snapshot) return;
        const tmp = file + '.' + require('node:crypto').randomUUID();
        try {
          fs.writeFileSync(tmp, JSON.stringify(snapshot), { flag: 'wx', mode: 0o600 });
          fs.renameSync(tmp, file);
        } catch (error) {
          console.warn('Window state:', error.message);
        }
      });
    },
  };
}
module.exports = { windowState, fitWindow };
