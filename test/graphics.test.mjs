import assert from 'node:assert/strict';
import test from 'node:test';
import {FrameLimiter,ResolutionGovernor,drawingRatio,graphicsProfile,graphicsProfiles,startupGraphics,targetFps} from '../dist/coast/graphics.mjs';

test('auto uses the handheld profile on touch devices and balanced on desktop',()=>{
  assert.equal(graphicsProfile('auto',true),graphicsProfiles.pixel);
  assert.equal(graphicsProfile('auto',false),graphicsProfiles.balanced);
  assert.equal(graphicsProfile('high',true),graphicsProfiles.high);
  assert.equal(graphicsProfile('toString',true),graphicsProfiles.pixel);
});

test('profile caps internal pixels and prevents unnecessary upsampling',()=>{
  for(const profile of Object.values(graphicsProfiles)){
    const w=3840,h=2160;
    assert.ok(w*h*drawingRatio(profile,w,h,2,1)**2<=profile.pixels+.001);
    assert.equal(drawingRatio(profile,400,300,1,1),1);
    assert.equal(drawingRatio(profile,400,300,1,.7),.7);
  }
});

test('adaptive resolution reacts to sustained frame pacing and recovers gradually',()=>{
  const governor=new ResolutionGovernor();
  assert.equal(targetFps,30);
  assert.equal(governor.sample(14,1.2,targetFps),false);
  assert.equal(governor.sample(29,1.2,targetFps),false);
  assert.equal(governor.sample(14,1.2,targetFps),false);
  assert.equal(governor.sample(14,1.2,targetFps),true);
  assert.equal(governor.scale,.9);
  for(let i=0;i<5;i++)governor.sample(30,1.2,targetFps);
  assert.ok(Math.abs(governor.scale-.95)<1e-10);
  for(let i=0;i<30;i++)governor.sample(15,1.2,targetFps);
  assert.equal(governor.scale,.55);
  governor.reset();
  assert.equal(governor.scale,1);
});


test('scene renders 30 frames per second across browser refresh rates',()=>{
  for(const refresh of [30,50,60,75,90,120,144,165,240]){
    const limiter=new FrameLimiter();
    let count=0;
    for(let i=0;i<refresh*10;i++){
      const now=Math.round(i*1000000/refresh)/1000;
      if(limiter.allow(now))count++;
    }
    assert.equal(count,300,`${refresh} Hz`);
  }
});

test('rounded 60 Hz callbacks and a long pause do not accumulate frame debt',()=>{
  const limiter=new FrameLimiter();
  const frames=[];
  for(let i=0;i<60;i++){
    const now=Math.round(i*10000/60)/10;
    if(limiter.allow(now))frames.push(i);
  }
  assert.deepEqual(frames,Array.from({length:30},(_,i)=>i*2));
  assert.equal(limiter.allow(10000),true);
  assert.equal(limiter.allow(10001),false);
  limiter.reset();
  assert.equal(limiter.allow(10002),true);
});


test('mobile startup uses the light render path even with a saved desktop choice',()=>{
  assert.deepEqual(startupGraphics('high',true,null),{choice:'pixel',lightweight:true});
  assert.deepEqual(startupGraphics('high',false,'pixel'),{choice:'pixel',lightweight:true});
  assert.deepEqual(startupGraphics('balanced',false,null),{choice:'balanced',lightweight:false});
  assert.ok(graphicsProfiles.pixel.pixels<500000);
});

test('the Pixel preview uses at most one internal pixel per CSS pixel and caps large viewports',()=>{
  const profile=graphicsProfiles.pixel;
  assert.equal(drawingRatio(profile,393,475,2.75,1),1);
  const width=570,height=688;
  const ratio=drawingRatio(profile,width,height,2.75,1);
  assert.ok(ratio<.8);
  assert.ok(width*height*ratio**2<=230400+.001);
});
