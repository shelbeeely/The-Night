// Pixel counts refer to the internal drawing buffer, before display scaling.
export const targetFps=30;
export const graphicsProfiles={
  pixel:{label:'Pixel 10',pixels:420000,dpr:1.25,aoScale:0,aoSamples:0,reflection:0,particles:1300,textureSize:1024,meshDetail:0},
  balanced:{label:'RTX 3060',pixels:2073600,dpr:1.75,aoScale:.5,aoSamples:16,reflection:.35,particles:2800,textureSize:2048,meshDetail:1},
  high:{label:'RTX 5070',pixels:3686400,dpr:2,aoScale:.65,aoSamples:24,reflection:.45,particles:3600,textureSize:2048,meshDetail:2}
};

export function graphicsProfile(choice,handheld){
  const key=Object.hasOwn(graphicsProfiles,choice)?choice:handheld?'pixel':'balanced';
  return graphicsProfiles[key];
}

export function startupGraphics(choice,handheld,override){
  const selected=Object.hasOwn(graphicsProfiles,override)?override:choice;
  const lightweight=handheld||selected==='pixel';
  return {choice:lightweight?'pixel':selected,lightweight};
}

export function drawingRatio(profile,width,height,dpr,scale){
  const limit=Math.sqrt(profile.pixels/Math.max(1,width*height));
  return Math.min(dpr,profile.dpr,limit)*scale;
}

export class ResolutionGovernor {
  scale=1;
  slow=0;
  fast=0;

  reset(){
    this.scale=1;
    this.clear();
  }

  clear(){
    this.slow=0;
    this.fast=0;
  }

  sample(fps,seconds,target){
    if(fps<target*.88){
      this.slow+=seconds;
      this.fast=0;
    }else if(fps>=target*.98){
      this.fast+=seconds;
      this.slow=0;
    }else{
      this.clear();
    }
    const previous=this.scale;
    if(this.slow>=2.4){
      this.scale=Math.max(.55,this.scale-.1);
      this.clear();
    }else if(this.fast>=6){
      this.scale=Math.min(1,this.scale+.05);
      this.clear();
    }
    return this.scale!==previous;
  }
}

const frameInterval=1000/targetFps;
// Browsers round animation timestamps and can report nominal 60 Hz ticks a
// fraction early. The tolerance is applied to the deadline, never accumulated.
const deadlineTolerance=.5;

export class FrameLimiter {
  deadline=null;

  reset(){
    this.deadline=null;
  }

  allow(now){
    if(this.deadline===null){
      this.deadline=now+frameInterval;
      return true;
    }
    const elapsed=now+deadlineTolerance-this.deadline;
    if(elapsed<0)return false;
    this.deadline+=(1+Math.floor(elapsed/frameInterval))*frameInterval;
    return true;
  }
}
