const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const scenes=require('./scenes.json');
const {chromium}=require('playwright-core');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080}});
    let manifest='', subtitles='WEBVTT\n\n';
    const tc=s=>'00:00:'+('0'+s).slice(-2)+'.000';
    for(const [i,[start,label,title,line]] of scenes.entries()){
      const end=scenes[i+1]?.[0]??48;
      const body=`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;color:white;background:#09131e;font:29px/1.4 Lato,sans-serif}
      main{height:1080px;box-sizing:border-box;padding:66px 0 0 56px;background:linear-gradient(90deg,#081521ed,#081521f5 26%,#0a142339),url(../../public/rift.png) center/cover}
      b{font-size:50px;letter-spacing:-2px;font-weight:900}span,small{color:#6aefe4}
      small{font-weight:bold;letter-spacing:4px;font-size:18px;text-transform:uppercase}
      section{position:absolute;top:350px;width:330px}h1{font-weight:900;line-height:1.04;letter-spacing:-2px;font-size:60px;margin:22px 0}
      p{color:#c0d7df}footer{position:absolute;bottom:75px;color:#9ebaca;font-size:21px}
      aside{position:absolute;inset:59px 47px 59px 431px;border:1px solid #436074;box-shadow:0 8px 55px #000a}
      .end{background:linear-gradient(90deg,#07101ef0,transparent 70%),url(../../public/rift.png) 35% 50%/cover;padding:310px 0 0 130px}
      .end b{font-size:144px;letter-spacing:-7px}.end p{font-size:46px;margin:15px 0 45px}.end span{font-weight:900}
      </style>`+(i===5?`<main class="end"><small>${label}</small><br><b>Wine<span>Rift</span></b><p>${line}</p><span>breathworklabs.github.io/winerift/</span></main>`:
      `<main><b>Wine<span>Rift</span></b><section><small>0${i+1} / ${label}</small><h1>${title}</h1><p>${line}</p></section><footer>Demo library<br>Simulated sessions</footer><aside></aside></main>`);
      fs.writeFileSync('scenes/'+i+'.html',body);
      fs.writeFileSync('narration/'+i+'.txt',title+' '+line+'\n');
      await page.goto(pathToFileURL(process.cwd()+'/scenes/'+i+'.html').href);
      await page.screenshot({path:'frames/'+i+'.png'});
      manifest+='file '+i+'.png\nduration '+(end-start)+'\n';
      subtitles+=tc(start)+' --> '+tc(end)+'\n'+title+' '+line+'\n\n';
    }
    fs.writeFileSync('frames/list',manifest+'file 5.png\n');
    fs.writeFileSync('../docs/media/demo.vtt',subtitles);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
