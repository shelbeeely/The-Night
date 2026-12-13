import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {beamTextureData,coefficient,sampledBeamLux,whiteSheeting} from '../dist/photometry.mjs';

const vendor=new URL('../dist/coast/vendor/build/',import.meta.url);
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(specifier==='three/tsl'||specifier==='three/webgpu'){
      return next(new URL(`three.${specifier.split('/')[1]}.min.js`,vendor).href,context);
    }
    return next(specifier,context);
  }
});
const {Vector3}=await import('three/webgpu');
const {signSample,signReturnNode}=await import('../dist/coast/sign-photometry.mjs');
const {vec3,float}=await import('three/tsl');
hooks.deregister();

test('white sheeting matches the bulletin and interpolates between samples',()=>{
  const expected=[[570,360,100],[400,240,50],[120,80,25]];
  for(const [row,observation] of whiteSheeting.observation.entries()){
    for(const [column,entrance] of whiteSheeting.entrance.entries()){
      assert.equal(coefficient('white',observation,entrance),expected[row][column]);
    }
  }
  assert.equal(coefficient('white',.35,10),392.5);
  assert.ok(coefficient('white',2,15)<coefficient('white',1,15));
  assert.equal(coefficient('white',.2,85),0);
});

test('beam sampling follows inverse-square falloff at fixed angles',()=>{
  const map=beamTextureData('low');
  const lux=(distance,power=1,along=1)=>sampledBeamLux(map,0,-2,distance,along,power);
  assert.ok(lux(10)>0);
  assert.equal(lux(10),4*lux(20));
  assert.equal(lux(10,0),0);
  assert.equal(lux(10,1,-1),0);
});

test('sign return uses both sight lines and the projected viewing area',()=>{
  const point=new Vector3(),normal=new Vector3(0,0,1);
  const eye=new Vector3(0,0,30),left=new Vector3(-.5,0,30),right=new Vector3(1,0,30);
  const a=signSample(point,normal,eye,left,2),b=signSample(point,normal,eye,right,3);
  assert.ok(a.observation<b.observation);
  assert.ok(a.ra>b.ra);
  assert.equal(a.luminance+b.luminance,2*a.ra+3*b.ra);
  assert.ok(a.faceLux<a.illuminance);
  assert.equal(signSample(point,normal,eye,left,0).luminance,0);
  assert.equal(signSample(point,normal,eye,new Vector3(0,0,-30),2).luminance,0);
  assert.equal(signSample(point,normal,new Vector3(0,0,-30),left,2).luminance,0);
  assert.ok(signReturnNode(vec3(0,0,1),vec3(0,0,1),vec3(0,0,1),float(2)).isNode);
});
