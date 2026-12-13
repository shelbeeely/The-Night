import assert from 'node:assert/strict';
import test from 'node:test';
import {course,roadOffset} from '../dist/coast/course.mjs';
import {parkedAccess,walkPosition} from '../dist/coast/walking.mjs';

const carAt=(s,offset)=>{
  const center=course(s,offset);
  return {...center,s,offset,heading:center.yaw};
};
const position=(result)=>course(result.s,result.offset);

test('the walker stops at the parked car and can slide along its side',()=>{
  const car=carAt(88,3);
  const door=parkedAccess(car);
  assert.equal(door.label,'driver’s door');
  const contact=walkPosition(door,{x:3,z:door.z-.2},car);
  assert.ok(contact.offset<1.8);
  assert.ok(contact.s>88.18);
  let point=position(contact);
  for(let i=0;i<20;i++)point=position(walkPosition(point,{...point,x:point.x+.1},car));
  assert.ok(point.x<1.8);
});

test('a car parked tight to the rail has an accessible passenger side',()=>{
  const car=carAt(88,-7.55);
  const door=parkedAccess(car);
  assert.equal(door.label,'passenger door');
  assert.ok(roadOffset(door.x,door.z)>-7.4);
});

test('the guardrail constrains walking on the straight and bend',()=>{
  for(const s of [88,143,200]){
    const car=carAt(60,1.56);
    for(const side of [-1,1]){
      const out=walkPosition(course(s,side*7),course(s,side*9),car);
      assert.ok(out.offset>=-7.41&&out.offset<=7.71);
      assert.ok(Math.abs(out.s-s)<.001);
    }
  }
});

test('walk out from the dock turnout and return to the boarding point',()=>{
  const car=carAt(140,6.2);
  const door=parkedAccess(car);
  assert.equal(door.label,'driver’s door');
  let point=door;
  function walkTo(target){
    for(let i=0;i<100;i++){
      const dx=target.x-point.x,dz=target.z-point.z;
      const distance=Math.hypot(dx,dz);
      if(distance<.03)return;
      const step=Math.min(distance,.12)/distance;
      point=position(walkPosition(point,{x:point.x+dx*step,z:point.z+dz*step},car));
    }
    assert.fail('Walking path did not reach the target');
  }
  const besideSign=course(145,3.1);
  walkTo(besideSign);
  walkTo(door);
  assert.ok(Math.hypot(point.x-door.x,point.z-door.z)<.03);
});
