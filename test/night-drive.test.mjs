import assert from 'node:assert/strict';
import test from 'node:test';
import {LENGTH,wrap} from '../dist/coast/course.mjs';
import {NightDrive,dockTurnout,routeStart,turnoutOffset} from '../dist/coast/night-drive.mjs';

const car=(s,offset=turnoutOffset,speed=0)=>({s,offset,speed});

test('the dock stop requires the marked shoulder and a nearly stationary car',()=>{
  const route=new NightDrive();
  route.start();
  assert.equal(route.canWalk(car(routeStart)),false);
  assert.equal(route.canWalk(car(dockTurnout,1.56)),false);
  assert.equal(route.canWalk(car(dockTurnout,turnoutOffset,3)),false);
  assert.equal(route.canWalk(car(dockTurnout)),true);
});

test('inspection, reboarding and a complete forward return unlock completion',()=>{
  const route=new NightDrive();
  route.start();
  route.exitCar();
  route.inspect(false);
  assert.equal(route.phase,'inspect');
  assert.equal(route.canDrive(1),false);
  route.inspect(true);
  assert.equal(route.canDrive(4),false);
  assert.equal(route.canDrive(1.4),true);
  route.enterCar(car(dockTurnout));
  for(let s=dockTurnout+1;s<=LENGTH+routeStart;s++)route.update(car(wrap(s),1.56,8));
  assert.equal(route.phase,'return');
  route.update(car(routeStart));
  assert.equal(route.phase,'complete');
});

test('backing up to the starting bay does not complete the route',()=>{
  const route=new NightDrive();
  route.start();route.exitCar();route.inspect(true);route.enterCar(car(dockTurnout));
  for(let s=dockTurnout-1;s>=routeStart;s--)route.update(car(s));
  assert.equal(route.phase,'return');
  route.cancel();
  assert.equal(route.canWalk(car(routeStart)),true);
  route.start();
  assert.equal(route.distance,0);
});

test('the stock Ammo vehicle can reach both marked bays',async()=>{
  const {readFileSync}=await import('node:fs');
  const {createRequire}=await import('node:module');
  const {makeVehicle}=await import('../dist/coast/vehicle.mjs');
  const {course}=await import('../dist/coast/course.mjs');
  const loadAmmo=createRequire(import.meta.url)('../dist/coast/vendor/ammo/ammo.wasm.js');
  const wasmBinary=readFileSync(new URL('../dist/coast/vendor/ammo/ammo.wasm.wasm',import.meta.url));
  const vehicle=makeVehicle(await loadAmmo({wasmBinary}));
  const route=new NightDrive();
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  vehicle.reset(routeStart,turnoutOffset);
  route.start();
  let state=vehicle.state();

  function followRoad(total,arrived){
    let progress=0;
    for(let step=0;step<12000&&!arrived();step++){
      const previous=state.s;
      const remaining=total-progress;
      const offset=remaining<34?turnoutOffset:1.56;
      const headingError=state.heading-course(state.s).yaw;
      const steer=clamp(.52*(offset-state.offset)-1.6*Math.atan2(Math.sin(headingError),Math.cos(headingError)),-1,1);
      const speed=clamp((remaining-1)*.55,0,8);
      const pedal=clamp((speed-state.speed)*.45,-.5,.55);
      state=vehicle.update(1/60,pedal,steer);
      progress+=wrap(state.s-previous+LENGTH/2)-LENGTH/2;
      route.update(state);
    }
    assert.ok(arrived(),`Stopped at ${state.s.toFixed(1)} m, offset ${state.offset.toFixed(2)} m`);
  }

  followRoad(dockTurnout-routeStart,()=>route.canWalk(state));
  vehicle.park();
  route.exitCar();route.inspect(true);route.enterCar(state);
  followRoad(LENGTH-(state.s-routeStart),()=>route.phase==='complete');
});

test('wet asphalt increases braking distance at the same entry speed',async()=>{
  const {readFileSync}=await import('node:fs');
  const {createRequire}=await import('node:module');
  const {makeVehicle}=await import('../dist/coast/vehicle.mjs');
  const loadAmmo=createRequire(import.meta.url)('../dist/coast/vendor/ammo/ammo.wasm.js');
  const wasmBinary=readFileSync(new URL('../dist/coast/vendor/ammo/ammo.wasm.wasm',import.meta.url));
  const engine=await loadAmmo({wasmBinary});
  function stopDistance(wetness){
    const vehicle=makeVehicle(engine);
    vehicle.reset(25,1.56);
    for(let step=0;step<1000&&vehicle.state().speed<12;step++)vehicle.update(1/60,.8,0,wetness);
    const start=vehicle.state();
    assert.ok(start.speed>=12&&start.speed<12.1);
    for(let step=0;step<300&&vehicle.state().speed>.2;step++)vehicle.update(1/60,-1,0,wetness);
    assert.ok(Math.abs(vehicle.state().speed)<=.2);
    return vehicle.state().s-start.s;
  }
  const dry=stopDistance(0),damp=stopDistance(.5),wet=stopDistance(1);
  assert.ok(dry>6&&dry<8);
  assert.ok(wet>damp&&damp>dry);
  assert.ok(wet>9&&wet<13);
});
