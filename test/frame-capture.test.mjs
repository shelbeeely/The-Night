import assert from 'node:assert/strict';
import test from 'node:test';
import {captureLimitMs,FrameCapture} from '../dist/coast/frame-capture.mjs';

const start={profile:'Pixel 10',weather:'Rain',mode:'drive',phase:'outbound',width:900,height:600,scale:100};

test('steady 30 FPS capture reports the target and no missed intervals',()=>{
  const capture=new FrameCapture();
  for(let i=0;i<=90;i++)capture.sample(5000+i*1000/30,start);
  const report=capture.report('stopped by player');
  assert.equal(report.frameIntervals,90);
  assert.equal(report.sustainedFps,30);
  assert.equal(report.p95Ms,33.33);
  assert.equal(report.overBudgetPercent,0);
  assert.equal(report.changes.length,1);
});

test('capture records slow frames and changes to weather and render scale',()=>{
  const capture=new FrameCapture();
  capture.sample(1000,start);
  capture.sample(1030,start);
  capture.sample(1070,{...start,weather:'Storm'});
  capture.sample(1090,{...start,weather:'Storm',scale:90,width:810,height:540});
  const report=capture.report('tab hidden');
  assert.equal(report.frameIntervals,3);
  assert.equal(report.sustainedFps,33.33);
  assert.equal(report.p95Ms,40);
  assert.equal(report.overBudgetPercent,33.33);
  assert.deepEqual(report.changes.map(change=>[change.elapsedMs,change.weather,change.scale]),
    [[0,'Rain',100],[70,'Storm',100],[90,'Storm',90]]);
});

test('time limit is measured from the first rendered frame',()=>{
  const capture=new FrameCapture();
  assert.equal(capture.sample(500,start),false);
  assert.equal(capture.report('stopped by player').sustainedFps,null);
  assert.equal(capture.sample(500+captureLimitMs-1,start),false);
  assert.equal(capture.sample(500+captureLimitMs,start),true);
});
