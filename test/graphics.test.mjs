import assert from 'node:assert/strict';
import test from 'node:test';
import {ResolutionGovernor,drawingRatio,graphicsProfile,graphicsProfiles,targetFps} from '../dist/coast/graphics.mjs';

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
