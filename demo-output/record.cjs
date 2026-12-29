const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const assert = require('node:assert/strict');
module.exports = async (win, run, delay, lang) => {
  assert.match(require('electron').app.getPath('userData'), /^\/tmp\/winerift-demo-[a-zA-Z0-9]+$/);
  assert.ok(process.env.DISPLAY && process.env.WINERIFT_RECORD === '1');
  assert.equal(process.env.WAYLAND_DISPLAY, undefined);
  win.setBounds({ x: 0, y: 0, width: 1440, height: 960 });
  await delay(950);
  await run(`(()=>{
    const dot=document.createElement('div');
    dot.id='demo-pointer';
    dot.popover='manual';
    dot.style.cssText='position:fixed;inset:auto;margin:0;padding:0;pointer-events:none;width:22px;height:22px;left:575px;top:235px;border-radius:50%;background:#73feeeac;border:2px solid white;box-shadow:0 1px 9px #02141f,0 0 0 5px #6effed40;transform:translate(-50%,-50%);transition:left .55s ease-in-out,top .55s ease-in-out';
    document.body.append(dot);
    dot.showPopover();
    return true;
  })()`);
  const file = path.join(__dirname, 'raw.' + lang + '.mp4');
  const rec = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'x11grab',
      '-draw_mouse',
      '0',
      '-video_size',
      '1440x960',
      '-framerate',
      '30',
      '-i',
      process.env.DISPLAY,
      '-an',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '13',
      '-pix_fmt',
      'yuv420p',
      file,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] }
  );
  const done = once(rec, 'exit');
  const start = Date.now();
  const at = async (t) => delay(Math.max(0, start + t * 1000 - Date.now()));
  async function click(time, sel) {
    await at(time);
    const selector = JSON.stringify(sel);
    await run(`(()=>{
      const el=document.querySelector(${selector});
      if(!el||el.disabled||!el.checkVisibility())throw Error('Missing '+${selector});
      const b=el.getBoundingClientRect(),p=document.getElementById('demo-pointer');
      if(b.top<0||b.bottom>innerHeight)throw Error('Off screen '+${selector});
      p.hidePopover();
      p.showPopover();
      p.getBoundingClientRect();
      p.style.left=(b.left+b.width*.48)+'px';
      p.style.top=(b.top+b.height*.5)+'px';
      return true;
    })()`);
    await delay(610);
    await run(
      `document.getElementById('demo-pointer').animate([{scale:1},{scale:1.65},{scale:1}],{duration:340});document.querySelector(${selector}).click();true`
    );
  }
  try {
    await click(2, '[data-quick=installed]');
    await click(4.5, '[data-quick=all]');
    await click(6.7, '[data-page=steam]');
    await click(9.2, '.view-switch button:last-child');
    await click(12.2, '.view-switch button:first-child');
    await click(13.8, '[data-page=gog]');
    await click(16, '.card[data-entry-id="demo-0"]');
    await click(19.5, '.store-panel label:has(input[type=checkbox]):last-of-type input');
    assert.ok(await run("!!document.querySelector('.store-panel input:checked')"));
    await click(22.5, '.store-panel header button');
    await click(23.8, '[data-page=epic]');
    await click(25.9, '.card[data-entry-id="demo-2"]');
    await click(28, '.store-confirm');
    await at(31);
    assert.ok(await run("!!document.querySelector('.store-job')"));
    await click(32.6, '.store-panel header button');
    await click(33.8, '.nav-stats');
    await click(36.7, '.stats-period button:first-child');
    await click(39.6, '.stats-period button:last-child');
    await at(41);
    await run("document.querySelector('.content').scrollBy({top:270,behavior:'smooth'})");
    await at(44);
  } finally {
    rec.stdin.end('q');
    if ((await done)[0] !== 0) throw Error('Recording failed');
  }
};
