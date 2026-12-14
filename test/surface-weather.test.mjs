import assert from 'node:assert/strict';
import test from 'node:test';
import {course} from '../dist/coast/course.mjs';
import {Weather} from '../dist/coast/weather.mjs';
import {SurfaceState,grid} from '../dist/coast/surface-state.mjs';
import {lunarLight} from '../dist/coast/moonlight.mjs';

test('rain rate and wind heading are independent',()=>{
  const weather=new Weather();
  weather.select('Storm');
  weather.windSpeed=10;weather.windDirection=90;weather.update(0);
  assert.equal(weather.rainRate,20);
  const east=weather.windX;
  weather.windDirection=270;weather.update(0);
  assert.ok(Math.abs(weather.windX+east)<1e-8);
  assert.equal(weather.rainRate,20);
  weather.select('Rain');assert.equal(weather.rainRate,4);
  weather.select('Drizzle');assert.equal(weather.rainRate,.5);
});

test('storm wets the road and clearing retains moisture before it dries',()=>{
  const surface=new SurfaceState(),weather=new Weather();
  const road=course(80,1),values=new Float32Array(4);
  weather.select('Storm');
  for(let i=0;i<240;i++)surface.update(.2,weather);
  const wet=surface.sample(road.x,road.z,values)[0];
  assert.ok(wet>.025);
  weather.select('Clear');
  surface.update(.2,weather);
  assert.ok(surface.sample(road.x,road.z,values)[0]>0);
  for(let i=0;i<320;i++)surface.update(.2,weather);
  assert.ok(surface.sample(road.x,road.z,values)[0]<wet);
});

test('wind reverses snow transport and tires compact fresh snow',()=>{
  const surface=new SurfaceState(),weather=new Weather();
  weather.select('Snow');weather.windSpeed=13;weather.windDirection=90;weather.update(0);
  const c=surface.cells.find(c=>c.offset>0&&c.offset<.5&&Math.abs(c.pz)<1);
  surface.snow[c.i]=4;surface.step(.2,weather);
  assert.ok(surface.snow[c.i+1]>surface.snow[c.i-1]);
  surface.snow.fill(0);surface.snow[c.i]=4;
  weather.windDirection=270;weather.update(0);surface.step(.2,weather);
  assert.ok(surface.snow[c.i-1]>surface.snow[c.i+1]);
  assert.equal(Math.floor((c.px-grid.x)/grid.cell)+Math.floor((c.pz-grid.z)/grid.cell)*grid.width,c.i);
  surface.compact(c.px,c.pz,1/60);
  assert.ok(surface.packed[c.i]>0);
  weather.select('Clear');surface.step(.2,weather);
  assert.ok(surface.slush[c.i]>0);
});

test('quarter moon, low elevation, and thick clouds reduce direct moonlight',()=>{
  const full=lunarLight(0,60,0),quarter=lunarLight(90,60,0);
  assert.ok(quarter.directLux<full.directLux*.2);
  assert.ok(lunarLight(0,10,0).directLux<full.directLux);
  const cloud=lunarLight(0,60,4);
  assert.ok(cloud.directLux<full.directLux*.03&&cloud.diffuseLux>0);
  assert.equal(lunarLight(0,-1,0).directLux,0);
});

test('a moving car redistributes loose snow sideways without moving packed snow',()=>{
  const surface=new SurfaceState(),point=course(88,1.56);
  const car={...point,heading:point.yaw,speed:14};
  for(const c of surface.cells){
    if(Math.abs(c.px-car.x)<1&&c.pz>car.z+1&&c.pz<car.z+2.5){
      surface.snow[c.i]=2;surface.packed[c.i]=.5;
    }
  }
  const before=surface.snow.reduce((sum,mass)=>sum+mass,0);
  const packed=surface.packed.slice();
  surface.wake({...car,speed:0},1/30,{windX:0,windZ:0});
  assert.equal(surface.snow.reduce((sum,mass)=>sum+mass,0),before);
  surface.wake(car,1/30,{windX:0,windZ:0});
  for(const side of [-1,1]){
    const sideMass=surface.cells.filter(c=>side*(c.px-car.x)>1.1).reduce((sum,c)=>sum+surface.snow[c.i],0);
    assert.ok(sideMass>0);
  }
  assert.ok(Math.abs(surface.snow.reduce((sum,mass)=>sum+mass,0)-before)<1e-4);
  assert.deepEqual(surface.packed,packed);
});

test('repeated cold tire passes glaze packed snow and warmth melts it',()=>{
  const surface=new SurfaceState(),weather=new Weather();
  const c=surface.cells.find(c=>Math.abs(c.offset-1.5)<.1);
  surface.snow[c.i]=3;
  surface.compact(c.px,c.pz,1/60,-3);
  assert.ok(surface.packed[c.i]>0);
  assert.equal(surface.ice[c.i],0);
  for(let i=0;i<60;i++)surface.compact(c.px,c.pz,1/60,-3);
  const glaze=surface.ice[c.i];
  assert.ok(glaze>.1);
  surface.encode();
  assert.ok(surface.sample(c.px,c.pz,new Float32Array(5))[4]>0);
  weather.select('Clear');surface.step(.2,weather);
  assert.ok(surface.ice[c.i]<glaze&&surface.water[c.i]>0);
});
