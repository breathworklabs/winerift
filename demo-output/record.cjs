const {spawn} = require('node:child_process');
const {once} = require('node:events');
const path = require('node:path');
module.exports=async(win,run,delay)=>{
  if (!process.env.DISPLAY || !process.env.WINERIFT_RECORD || !/^\/tmp\/winerift-demo-/.test(require('electron').app.getPath('userData'))) throw Error('Use the demo profile');
  win.setBounds({x:0,y:0,width:1440,height:960});
  await delay(900);
  const rec=spawn('ffmpeg',['-loglevel','error','-y','-f','x11grab','-draw_mouse','0','-video_size','1440x960','-framerate','24','-i',process.env.DISPLAY,'-an','-c:v','libx264','-preset','veryfast','-crf','14','-pix_fmt','yuv420p',path.join(__dirname,'raw.mp4')],{stdio:['pipe','inherit','inherit']});
  const done=once(rec,'exit');
  const start=Date.now();
  const at=async t=>delay(Math.max(0,start+t*1000-Date.now()));
  await run(`const dot=document.createElement('div');dot.id='demo-pointer';dot.style.cssText='position:fixed;z-index:999999;pointer-events:none;width:19px;height:19px;left:630px;top:210px;border-radius:50%;background:#73feee93;border:2px solid white;box-shadow:0 2px 10px #02141f;transform:translate(-50%,-50%);transition:left .52s ease-in-out,top .52s ease-in-out';document.body.append(dot);true`);
  async function click(time,sel){
    await at(time);
    await run(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)throw Error('Missing '+${JSON.stringify(sel)});const b=el.getBoundingClientRect(),p=document.getElementById('demo-pointer');p.style.left=(b.left+b.width*.48)+'px';p.style.top=(b.top+b.height*.5)+'px';return true})()`);
    await delay(600);
    await run(`document.getElementById('demo-pointer').animate([{scale:1},{scale:1.65},{scale:1}],{duration:340});document.querySelector(${JSON.stringify(sel)}).click();true`);
  }
  try {
    await click(2,'.nav-favorites');
    await click(5,'.nav-all');
    await click(8,'#library-sort');
    await click(10,'[data-sort="recent"]');
    await click(13,'#library-sort');
    await click(15,'[data-sort="playtime"]');
    await click(18,'.nav-stats');
    await click(21,'.stats-period button');
    await click(24,'.stats-period button:last-child');
    await click(27,'.stats-rank');
    await at(30);await run("document.querySelector('.content').scrollBy({top:320,behavior:'smooth'})");
    await at(33);await run("document.querySelector('.content').scrollTo({top:0,behavior:'smooth'})");
    await click(35,'.nav-all');
    await click(38,'.nav-favorites');
    await click(41,'.nav-all');
    await at(43);await run("document.getElementById('demo-pointer').remove()");
    await at(49);
  } finally {
    rec.stdin.end('q');
    if((await done)[0]!==0)throw Error('Recording failed');
  }
};
