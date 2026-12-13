// Run in Xvfb with a new --user-data-dir=/tmp/winerift-demo-XXXXXX.
const {app,ipcMain}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dir=app.getPath('userData');
assert.match(dir,/^\/tmp\/winerift-demo-[a-zA-Z0-9]+$/);
const titles=['Amber Wake','Blue Meridian','Cascade','Dead Signal','Evergreen','Far Horizon','Glass Harbor','Helio','Iron Crown','Juniper','Kestrel','Last Orbit','Moon Drift','Nadir'];
const palettes=['521631 ff7843 ffedac 250f27','091649 00c4ef aefff2 070e2b','29234b fc77bd fff1c8 191739','4c0b18 ed3939 ffb866 180e20','10414a 4cc197 fff8b9 06232b','382071 9771e9 ffdab8 161535','102244 f19049 fff3ca 082338','971d23 ffba35 fffba1 451730','192344 7e9ab6 ffffff 0a1321','1f284a 0fd3b4 fde789 0c1c36','3f2044 e45459 fdd5b2 240e2a','0f0a27 6634cf ff9dcc 100b1d','630440 d24b80 fee7ad 290f28','003239 1db8b8 fbf7d1 001521'];
function art(i,wide){
 let seed=30+i;
 const random=()=> (seed=seed*16807%2147483647)/2147483647;
 const [sky,light,sun,ink]=palettes[i].split(' ').map(x=>'#'+x);
 const x=[136,214,150,100,200][i%5];
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480" viewBox="0 0 320 480"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="'+sky+'"/><stop offset=".61" stop-color="'+light+'"/><stop offset="1" stop-color="'+ink+'"/></linearGradient></defs><rect width="320" height="480" fill="url(#g)"/>';
 for(let n=0;n<85;n++)svg+='<circle fill="white" opacity=".65" cx="'+random()*320+'" cy="'+random()*225+'" r="'+random()*1.4+'"/>';
 svg+='<circle fill="'+sun+'" cx="'+x+'" cy="160" r="'+[75,46,94,58,36][i%5]+'"/>';
 if(i%3===2)svg+='<ellipse cx="'+x+'" cy="160" rx="160" ry="21" fill="none" stroke="white" stroke-width="4" transform="rotate(-23 '+x+' 160)"/>';
 for(let n=0;n<4;n++){
   const y=180+n*54;
   let d='M-10 490';
   for(let a=-10;a<360;a+=10){
    const h=y+Math.sin(a/53+i+n)*34+random()*24;
    if(i%4===3)d+=' V'+(h-70*random())+' H'+a;
    else if((i%4===0||i%4===1)&&n>1)d+=' L'+(a-4)+' '+h+' l6 -'+(10+random()*50)+' L'+(a+8)+' '+h;
    else d+=' L'+a+' '+h;
   }
   svg+='<path d="'+d+' V490Z" fill="'+ink+'" opacity="'+(.25+n*.25)+'"/>';
 }
 if(!wide)titles[i].toUpperCase().split(' ').reverse().forEach((word,k)=>{
  svg+='<text x="160" y="'+(425-k*40)+'" text-anchor="middle" font-family="DejaVu Sans" font-size="'+Math.min(38,225/word.length*1.3)+'" font-weight="bold" letter-spacing="2" fill="white">'+word+'</text>';
 });
 return 'data:image/svg+xml;base64,'+Buffer.from(svg+'</svg>').toString('base64');
}
const games=titles.slice(0,12).map((name,i)=>{
 const playSessions=Array.from({length:17-i},(_,k)=>({startedAt:Date.now()-((k*3+i*5)%28)*86400000-(i*4+8)*600000,seconds:900+((i*131+k*478)%5400)}));
 return {id:'demo-'+i,name,playSessions,playtimeSeconds:playSessions.reduce((n,x)=>n+x.seconds,0),favorite:i===1||i===5,steam:{appId:i+1,name,portraitImage:'cover:'+i,headerImage:'small:'+i}};
});
fs.writeFileSync(dir+'/library.json',JSON.stringify({version:1,games}),{flag:'wx'});
fs.writeFileSync(dir+'/integrations.json',JSON.stringify({metadata:false,images:true,news:false,hltb:false,cache:false}));
global.fetch=async()=>{throw Error('Network disabled for demo')};
app.once('browser-window-created',(_,win)=>{
 win.setContentSize(1390,1020);
 const run=code=>win.webContents.executeJavaScript(code);
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function wait(code){for(let n=0;n<100;n++){if(await run(code))return;await delay(60)}throw Error(code)}
 async function shot(name){
  await delay(450);
  fs.writeFileSync(path.join(__dirname,'../docs/screenshots',name+'.png'),(await win.webContents.capturePage()).toPNG());
 }
 win.webContents.once('did-finish-load',async()=>{
  try{
   await wait("!!document.querySelector('.poster img')");
   await delay(350);
   for(const lang of ['en','pl']){
    await run("localStorage.setItem('wine-library-language','"+lang+"')");
    await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.reload()});
    await wait("Array.from(document.querySelectorAll('.poster img')).filter(i=>i.naturalWidth).length===12");
    assert.equal(await run("document.documentElement.lang"),lang);
    await shot('library-'+lang);
    await run("document.querySelector('.nav-stats').click()");
    await wait("!!document.querySelector('.stats-rank')");
    await shot('stats-'+lang);
   }
   app.exit(0);
  }catch(e){console.error(e);app.exit(1)}
 });
});
require('../electron/main.cjs');
ipcMain.removeHandler('image-cache:steam');
ipcMain.handle('image-cache:steam',(_,url)=>art(Number(url.split(':')[1]),url.startsWith('small')));
