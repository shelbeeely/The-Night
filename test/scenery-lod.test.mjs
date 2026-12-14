import assert from 'node:assert/strict';
import test from 'node:test';
import {distanceTier,sceneryDistances} from '../dist/coast/scenery-lod.mjs';

test('LOD selects nearby, middle, and distant scenery',()=>{
  for(const {tree,rock} of sceneryDistances){
    for(const distances of [tree,rock]){
      const [near,far]=distances;
      assert.equal(distanceTier(near**2,-1,distances),0);
      assert.equal(distanceTier(((near+far)/2)**2,-1,distances),1);
      assert.equal(distanceTier((far+1)**2,-1,distances),2);
    }
  }
});

test('walking back and forth near a boundary does not repeatedly swap meshes',()=>{
  const distances=[30,70];
  assert.equal(distanceTier(33**2,0,distances),0);
  assert.equal(distanceTier(37**2,0,distances),1);
  assert.equal(distanceTier(29**2,1,distances),1);
  assert.equal(distanceTier(23**2,1,distances),0);
  assert.equal(distanceTier(68**2,2,distances),2);
  assert.equal(distanceTier(63**2,2,distances),1);
});

test('sector indexing is continuous around zero and uses 32 m cells',async()=>{
  const {scenerySector,projectedDistanceScale}=await import('../dist/coast/scenery-lod.mjs');
  assert.equal(scenerySector(-.01,-32),'-1:-1');
  assert.equal(scenerySector(0,31.999),'0:0');
  assert.equal(scenerySector(32,32),'1:1');
  assert.ok(projectedDistanceScale(450,64)<projectedDistanceScale(800,64));
});
