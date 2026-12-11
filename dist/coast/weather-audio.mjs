export function weatherAudio(){
  let ctx,bus,bed,gust,rumble,enabled=false;
  const strikes=new Set();
  function noise(seconds){
    const n=Math.round(ctx.sampleRate*seconds),f=Math.round(ctx.sampleRate*.5);
    const samples=Float32Array.from({length:n+f},()=>Math.random()*2-1);
    const buffer=ctx.createBuffer(1,n,ctx.sampleRate),out=buffer.getChannelData(0);
    out.set(samples.subarray(0,n));
    for(let i=0;i<f;i++){const t=i/f*Math.PI/2;out[i]=samples[i]*Math.sin(t)+samples[n+i]*Math.cos(t);}
    return buffer;
  }
  function layer(hz){
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    src.buffer=noise(4);src.loop=true;filter.frequency.value=hz;gain.gain.value=0;
    src.connect(filter).connect(gain).connect(bus);src.start();return gain;
  }
  function cancel(){for(const src of strikes)src.stop();strikes.clear();}
  async function toggle(on){
    enabled=on;if(!on)cancel();
    if(on&&!ctx){
      ctx=new AudioContext();bus=ctx.createGain();bus.gain.value=0;bus.connect(ctx.destination);
      bed=layer(4200);gust=layer(450);rumble=noise(5);
    }
    if(ctx){if(on)await ctx.resume();bus.gain.setTargetAtTime(enabled?.5:0,ctx.currentTime,.08);}
  }
  function update(w){
    if(!ctx||!enabled)return;
    const now=ctx.currentTime;
    bed.gain.setTargetAtTime(w.mode==='Snow'?.045:.20*w.rain,now,.4);
    gust.gain.setTargetAtTime(w.mode==='Snow'?.06+.40*w.gust:w.mode==='Storm'?.32:.02,now,.5);
    if(!w.strike)return;
    const {gain,delay}=w.strike,start=now+delay;
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain();
    src.buffer=rumble;filter.frequency.value=95+220*gain;
    level.gain.setValueAtTime(.001,start);level.gain.exponentialRampToValueAtTime(gain*1.4,start+.16);
    level.gain.exponentialRampToValueAtTime(.001,start+4.5);
    src.connect(filter).connect(level).connect(bus);strikes.add(src);
    src.onended=()=>{strikes.delete(src);src.disconnect();filter.disconnect();level.disconnect();};
    src.start(start);src.stop(start+4.6);
  }
  return {toggle,cancel,update};
}
