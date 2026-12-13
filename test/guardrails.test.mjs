import assert from 'node:assert/strict';
import test from 'node:test';
import {course} from '../dist/coast/course.mjs';
import {guardrailBlocks} from '../dist/coast/guardrails.mjs';

const point=(s,offset,y)=>({...course(s,offset),y});

test('a low ray crossing either straight guardrail is blocked',()=>{
  const lamp=point(88,1.56,.68);
  assert.ok(guardrailBlocks(lamp,point(89,12,.68)));
  assert.ok(guardrailBlocks(lamp,point(89,-12,.68)));
  assert.equal(guardrailBlocks(lamp,point(89,4,.68)),false);
  assert.equal(guardrailBlocks(lamp,point(89,12,2.2)),false);
  assert.equal(guardrailBlocks({...lamp,y:.25},point(89,12,.25)),false);
});

test('rays can cross curved rails or remain inside the bend',()=>{
  const lamp=point(171,2,.68);
  assert.ok(guardrailBlocks(lamp,point(174,13,.68)));
  assert.ok(guardrailBlocks(lamp,point(174,-13,.68)));
  assert.equal(guardrailBlocks(lamp,point(177,2,.68)),false);
});

test('a long chord can hit a rail even when both endpoints are in the lane',()=>{
  assert.ok(guardrailBlocks(point(133,2,.68),point(206,2,.68)));
});
