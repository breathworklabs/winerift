// Original eight-bar synth pattern. Stereo, 48 kHz, 16-bit little endian.
const fs=require('node:fs'),rate=48000;
const score=[[50,57,64,65],[46,53,60,62],[41,48,55,57],[48,55,62,64]];
const buffer=new Float32Array(rate*48*2);
function play(start,note,length,vol,pan,attack){
 const w=2*Math.PI*440*2**((note-69)/12);
 for(let i=0;i<length*rate;i++){
  const t=i/rate,p=(Math.round(start*rate)+i)*2;
  if(p>=buffer.length)break;
  const env=Math.min(1,t/attack)*Math.exp(-t*3/length)*Math.min(1,(length-t)*5);
  const v=vol*env*(Math.sin(t*w)+.21*Math.sin(t*w*2.002)+.08*Math.sin(t*w*3));
  buffer[p]+=v*(1-pan);buffer[p+1]+=v*(1+pan);
 }
}
for(let bar=0;bar<16;bar++){
 const chord=score[bar%4],start=bar*3;
 chord.forEach((n,i)=>play(start,n,4.4,.092,i*.22-.33,.34));
 play(start,chord[0]-12,2.9,.14,0,.036);
 [2,1,3,2,0,1,2,3].forEach((id,k)=>{
  if(bar%4===3&&k>4)return;
  play(start+k*.375,chord[id]+(k%3?12:24),1.6,k%2?.049:.093,k%2?.31:-.3,.012);
 });
}
const b=Buffer.alloc(buffer.length*2);
buffer.forEach((v,i)=>b.writeInt16LE(Math.round(Math.tanh(v*1.35)*27000*Math.min(1,(buffer.length-i)/(rate*4))),i*2));
fs.writeFileSync('frames/music.pcm',b);
