const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const scenes = require('./scenes.json');
const { chromium } = require('playwright-core');
const version = require('../package.json').previewVersion.split('-')[1];
const tc = (s) => '00:00:' + String(s).padStart(2, '0') + '.000';
const brand = '<b>Wine<span>Rift</span></b>';
const styles = `
  body{margin:0;color:#f6fbff;background:#09131e;font:30px/1.4 Lato,sans-serif}
  main{height:1080px;box-sizing:border-box;padding:63px 0 0 48px;background:linear-gradient(90deg,#071722 2%,#0d2232eb 22%,#08132461),url(../../public/rift.png) center/cover}
  b{font-size:56px;letter-spacing:-2px;font-weight:900}span,small{color:#72efe2}
  small{font-weight:800;letter-spacing:3px;font-size:21px;text-transform:uppercase}
  section{position:absolute;top:335px;width:348px}
  h1{font-weight:900;line-height:1.06;letter-spacing:-2px;font-size:58px;margin:24px 0}
  p{color:#c6dce7;margin:0;text-wrap:pretty}
  footer{position:absolute;bottom:68px;color:#acbfcd;font-size:22px;line-height:1.5}
  .steps{display:flex;gap:10px;margin-top:28px}
  i{width:55px;height:5px;border-radius:4px;background:#354d61}
  .done{background:#72efe2}
  aside{position:absolute;inset:59px 47px 59px 431px;border:1px solid #527383;box-shadow:0 12px 56px #0009}
  .end{background:linear-gradient(90deg,#07101ef7,transparent 70%),url(../../public/rift.png) 35% 50%/cover;padding:310px 0 0 130px}
  .end b{font-size:144px;letter-spacing:-7px}.end p{font-size:46px;margin:15px 0 45px}.end span{font-weight:900}
`;
async function render(page, lang) {
  const pl = lang === 'pl',
    suffix = pl ? '-pl' : '';
  let manifest = '',
    subtitles = 'WEBVTT\n\n';
  for (const [i, scene] of scenes.entries()) {
    const [label, title, line] = scene[lang];
    const end = scenes[i + 1]?.at ?? 48;
    const last = i === scenes.length - 1;
    const steps = scenes
      .slice(0, -1)
      .map((_, n) => '<i class="' + (n <= i ? 'done' : '') + '"></i>')
      .join('');
    const body =
      `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>${styles}</style>` +
      (last
        ? `<main class="end"><small>${label} · ${version}</small><br>${brand}<p>${line}</p><span>breathworklabs.github.io/winerift/${pl ? 'pl.html' : ''}</span></main>`
        : `<main>${brand}<div class="steps">${steps}</div>
      <section><small>0${i + 1} &nbsp;/&nbsp; ${label}</small><h1>${title}</h1><p>${line}</p></section>
      <footer>WineRift · ${version}<br>${pl ? 'Dane i pobieranie symulowane' : 'Simulated data and downloads'}</footer><aside></aside></main>`);
    const file = (pl ? 'frames/' : 'scenes/') + i + suffix + '.html';
    fs.writeFileSync(file, body + '\n');
    if (!pl) fs.writeFileSync('narration/' + i + '.txt', label + ' — ' + title + '\n' + line + '\n');
    await page.goto(pathToFileURL(process.cwd() + '/' + file).href);
    await page.evaluate(() => document.fonts.ready);
    if (
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('section, section *')).some(
          (el) => el.scrollWidth > 350 || el.getBoundingClientRect().bottom > 905
        )
      )
    )
      throw Error('Overflow ' + file);
    await page.screenshot({ path: 'frames/' + i + suffix + '.png' });
    manifest += 'file ' + i + suffix + '.png\nduration ' + (end - scene.at) + '\n';
    subtitles +=
      tc(scene.at) + ' --> ' + tc(end) + '\n' + (last ? 'WineRift' : label) + ' — ' + line + '\n\n';
  }
  fs.writeFileSync('frames/list' + suffix, manifest + 'file ' + (scenes.length - 1) + suffix + '.png\n');
  fs.writeFileSync('../docs/media/demo' + suffix + '.vtt', subtitles.trimEnd() + '\n');
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    for (const lang of ['en', 'pl']) await render(page, lang);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
