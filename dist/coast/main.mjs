import * as T from 'three/webgpu';
import {updateGlass,resetGlass} from './windshield.mjs';
import {Weather} from './weather.mjs';
import {weatherAudio} from './weather-audio.mjs';
import {makeRain,surfaceWater} from './rain.mjs';
import {uniform} from 'three/tsl';
import {makeVehicle} from './vehicle.mjs';
import {attachStick} from './sticks.mjs';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import {boulevard} from './world.mjs';
import {coverage} from './materials.mjs';
import {makeSky,skyFlash,cloudAmount} from './sky.mjs';
import {pipeline} from './pipeline.mjs';
import {assetLoaders} from './loaders.mjs';
import {Driver,course,wrap,LENGTH} from './course.mjs';
import {lamps,axes,power,flashlight,lampRight,lampUp} from './headlamps.mjs';
import {referenceStart} from './road-surface.mjs';

const stage=document.querySelector('#stage'),status=document.querySelector('#status'),hud=document.querySelector('#hud'),controls=document.querySelector('#controls');
let renderer, gui;
function stop(title,detail){
  document.querySelector('#pads').hidden=true;renderer?.setAnimationLoop(null);gui?.hide();controls.inert=true;hud.hidden=true;
  status.hidden=false;status.querySelector('h1').textContent=title;status.querySelector('p').textContent=detail;
  if(renderer) renderer.domElement.style.display='none';
}
async function start(){
  if(!navigator.gpu){stop('WebGPU required','This browser does not expose WebGPU here. Open the scene over HTTPS in a WebGPU-enabled browser.');return;}
  renderer=new T.WebGPURenderer({antialias:false,powerPreference:'high-performance'});
  // Three r180 installs a WebGL2 recovery callback. Disable it before backend init.
  renderer._getFallback=null;
  try{await renderer.init();}catch(e){stop('WebGPU unavailable',e.message);return;}
  if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU backend required.');
  renderer.backend.device.lost.then(info=>stop('GPU device lost',info.message||'Reload to request a new WebGPU device.'));
  renderer.toneMapping=T.AgXToneMapping;renderer.toneMappingExposure=1.16;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  stage.prepend(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.09,750);
  const rig=new T.Group();scene.add(rig);rig.add(camera);
  const direction=uniform(new T.Vector3()),sky=makeSky(direction);scene.add(sky);
  const moon=new T.DirectionalLight(0x9bb6d5,.095), fill=new T.HemisphereLight(0x9ab7d0,0x383335,.11);
  moon.castShadow=true;moon.shadow.mapSize.set(1024,1024);moon.shadow.normalBias=.025;
  Object.assign(moon.shadow.camera,{left:-32,right:32,top:32,bottom:-32,near:.5,far:180});moon.shadow.camera.updateProjectionMatrix();
  scene.add(moon,moon.target,fill);
  const config={elevation:14,moonLux:moon.intensity,puddles:coverage.value,haze:.021,bloom:.25,exposure:1.16};
  function moveMoon(){const e=T.MathUtils.degToRad(config.elevation);direction.value.set(-.36*Math.cos(e),Math.sin(e),-.933*Math.cos(e)).normalize();}
  moveMoon();
  const environment=new T.Scene();environment.add(makeSky(direction));
  const pmrem=new T.PMREMGenerator(renderer);let env;
  function bake(){const next=pmrem.fromScene(environment,0,.1,700,{size:128});scene.environment=next.texture;env?.dispose();env=next;}
  bake();scene.environmentIntensity=.55;
  const {density,updateStreetlights}=boulevard(scene);
  sky.material.fog=true;
  const weather=new Weather(),audio=weatherAudio();
  const lightning=new T.DirectionalLight(0xe8eeff,0);
  scene.add(lightning,lightning.target);
  const options={weather:'Rain',sound:false,flashes:!matchMedia('(prefers-reduced-motion: reduce)').matches};
  let lastLook=NaN,lastAudio=-1;
  function refreshWeather(force=false){
    const look=weather.gust+weather.pack;
    if(!force && Math.abs(lastLook-look)<.006)return;
    lastLook=look;
    const mode=weather.mode;
    cloudAmount.value={Clear:.15,Rain:1,Storm:1.25,Snow:1.12}[mode];
    density.value=config.haze*({Clear:.35,Rain:1,Storm:1.8,Snow:1.15+weather.gust*2.8}[mode]);
    moon.intensity=config.moonLux*({Clear:1.7,Rain:1,Storm:.46,Snow:.85-.38*weather.gust}[mode]);
  }
  const updateRain=makeRain(scene);
  const beamRotation=new T.Quaternion(),flashRotation=new T.Quaternion();
  const pan=new T.Vector3(0,1,0);
  const loaders=assetLoaders(renderer);window.addEventListener('pagehide',()=>loaders.ktx.dispose(),{once:true});
  const wipers=uniform(1);
  const {post,glow}=pipeline(renderer,scene,camera,wipers);
  gui=new GUI({container:stage,title:'Lighting lab'});gui.close();
  function selectWeather(mode){
    weather.select(mode);audio.cancel();skyFlash.value=0;refreshWeather(true);bake();
  }
  const weatherControl=gui.add(options,'weather',['Clear','Rain','Storm','Snow']).name('Weather').onChange(selectWeather);
  gui.add(options,'sound').name('Weather audio').onChange(on=>audio.toggle(on).catch(console.error));
  gui.add(wipers,'value',{On:1,Off:0}).name('Wipers');
  gui.add(options,'flashes').name('Lightning flashes');
  gui.add(config,'elevation',3,80,.5).name('Moon elevation (°)').onChange(moveMoon).onFinishChange(bake);
  gui.add(config,'moonLux',0,1,.01).name('Moonlight (lux)').onChange(()=>refreshWeather(true));
  gui.add(config,'puddles',0,1,.01).name('Puddle coverage').onChange(v=>coverage.value=v);
  gui.add(weather,'intensity',0,1,.01).name('Rain intensity');
  gui.add(config,'haze',0,.045,.001).name('Coastal fog').onChange(()=>refreshWeather(true));
  gui.add(config,'bloom',0,1.4,.01).name('Neon bloom').onChange(v=>glow.strength.value=v);
  gui.add(config,'exposure',.25,3,.01).name('AgX exposure').onChange(v=>renderer.toneMappingExposure=v);
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(900000/(w*h))));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);resize();
  status.querySelector('p').textContent='Starting vehicle physics…';
  await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('./vendor/ammo/ammo.wasm.js',import.meta.url).href;
    script.onload=resolve;script.onerror=()=>reject(new Error('Could not load the Ammo.js vehicle engine.'));
    document.head.append(script);
  });
  const wasm=await fetch(new URL('./vendor/ammo/ammo.wasm.wasm',import.meta.url));
  if(!wasm.ok)throw new Error('Could not load the vehicle physics module.');
  const wasmBinary=await wasm.arrayBuffer();
  const physics=await new Promise((resolve,reject)=>{
    window.Ammo({wasmBinary,onAbort:reason=>reject(new Error(String(reason)))}).then(resolve,reject);
  });
  const vehicle=makeVehicle(physics);
  const driver=new Driver(),held=new Set();let walking=false,lights=true;
  const leftPad=document.querySelector('#left-stick'),rightPad=document.querySelector('#right-stick');
  const left=attachStick(leftPad),right=attachStick(rightPad);
  let pitch=0;
  function release(){left.clear();right.clear();held.clear();}
  function reset(){release();driver.reset();driver.s=88;vehicle.reset(driver.s,driver.offset);pitch=0;}
  reset();
  function switchMode(){
    release();walking=!walking;driver.speed=0;driver.wheel=0;pitch=0;
    if(walking){
      const p=vehicle.state();vehicle.park();driver.s=p.s;driver.offset=p.offset;driver.angle=p.heading-course(p.s).yaw;
    }
    leftPad.dataset.axis=walking?'xy':'x';rightPad.dataset.axis=walking?'xy':'y';
    leftPad.querySelector('.legend').textContent=walking?'Move':'Steer';
    rightPad.querySelector('.legend').textContent=walking?'Look':'Gas / brake';
    document.querySelector('#travel').textContent=walking?'Drive':'Walk';
    document.querySelector('footer small').textContent=walking?'WASD to move · Arrows to look · E to drive':'WASD to drive · E to walk';
  }
  const reference=document.querySelector('#reference');
  reference.onchange=()=>{
    const mode=reference.value;
    if(!mode)return;
    if(walking)switchMode();
    lights=true;reset();driver.s=referenceStart;vehicle.reset(referenceStart,driver.offset);
    weather.intensity=.32;surfaceWater.value={Clear:0,Rain:.76,Storm:.98}[mode];
    weather.pack=0;resetGlass({Clear:0,Rain:.32,Storm:1}[mode]);config.exposure=1.16;renderer.toneMappingExposure=1.16;
    config.puddles=.54;coverage.value=.54;config.haze=.021;
    weatherControl.setValue(mode);gui.controllers.forEach(controller=>controller.updateDisplay());
    reference.value='';
  };
  document.querySelector('#travel').onclick=switchMode;document.querySelector('#reset').onclick=reset;
  function key(e,on){
    if(on && (gui.domElement.contains(e.target)||e.target===reference))return;
    const k=e.key.toLowerCase();
    if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){
      e.preventDefault();if(on)held.add(k);else held.delete(k);
    }
    if(on&&!e.repeat){if(k==='e')switchMode();if(k==='f')lights=!lights;if(k==='r')reset();}
  }
  window.addEventListener('keydown',e=>key(e,true));window.addEventListener('keyup',e=>key(e,false));
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  const pair=(positive,negative)=>Number(held.has(positive))-Number(held.has(negative));
  const axis=v=>T.MathUtils.clamp(v,-1,1);
  const lampButton=document.createElement('button');lampButton.textContent='Lights';lampButton.onclick=()=>{lights=!lights;};controls.append(lampButton);
  let then=0,lastHUD=0,frames=0;
  function frame(now){
    try{
      const dt=Math.min(.05,Math.max(0,(now-then)/1000));then=now;
      const arrowsX=pair('arrowright','arrowleft'),arrowsY=pair('arrowup','arrowdown');
      const throttle=axis(pair('w','s')+(walking?left.axes.y:right.axes.y+arrowsY));
      const steer=axis(pair('d','a')+left.axes.x+(walking?0:arrowsX));
      if(walking)pitch=T.MathUtils.clamp(pitch+axis(right.axes.y+arrowsY)*1.5*dt,-1.05,1.05);
      if(walking){
        driver.step(dt,Math.max(0,throttle),Math.max(0,-throttle),steer,true,axis(right.axes.x+arrowsX));
        const p=course(driver.s,driver.offset);
        rig.position.set(p.x,0,p.z);rig.rotation.set(0,-(p.yaw+driver.angle),0);
      }else{
        const p=vehicle.update(dt,throttle,steer);
        driver.s=p.s;driver.speed=p.speed;
        rig.position.set(p.x,p.y-.49,p.z);
        rig.quaternion.set(p.qx,p.qy,p.qz,p.qw);rig.rotateY(Math.PI);
      }
      camera.position.set(walking?0:-.32,walking?1.7:1.24,0);camera.rotation.x=pitch-.025;
      sky.position.copy(rig.position);moon.target.position.copy(rig.position);moon.position.copy(direction.value).multiplyScalar(80).add(rig.position);
      rig.getWorldQuaternion(beamRotation);
      if(walking)camera.getWorldQuaternion(beamRotation);
      lampRight.value.set(1,0,0).applyQuaternion(beamRotation);
      lampUp.value.set(0,1,0).applyQuaternion(beamRotation);
      flashlight.value=walking?1:0;
      lamps.forEach((lamp,i)=>{
        lamp.value.set(walking?.23:(i?.69:-.69),walking?1.43:.69,walking?-.25:-1.6);
        rig.localToWorld(lamp.value);
        flashRotation.setFromAxisAngle(pan,walking?0:(i?.006:-.002));
        axes[i].value.set(0,0,-1).applyQuaternion(flashRotation).applyQuaternion(beamRotation);
        power[i].value=lights&&(!walking||i===0)?1:0;
      });
      updateStreetlights(rig.position);
      weather.update(dt);refreshWeather();
      if(weather.strike){
        lightning.target.position.copy(rig.position);
        lightning.position.set(Math.sin(weather.bearing)*60,38,Math.cos(weather.bearing)*60).add(rig.position);
      }
      const flash=options.flashes?weather.flash:0;
      lightning.intensity=flash*3.2;skyFlash.value=flash;
      if(weather.strike||now-lastAudio>=100){audio.update(weather);lastAudio=now;}
      updateRain(dt,camera,weather);
      updateGlass(dt,weather.rain,walking,wipers.value);
      post.render();frames++;
      if(now-lastHUD>600){hud.textContent=(walking?'WALK':'DRIVE')+'  ·  '+Math.round(Math.abs(driver.speed)*3.6)+' km/h  ·  '+Math.round(wrap(driver.s))+' / '+Math.round(LENGTH)+' m  ·  '+Math.round(frames*1000/(now-lastHUD))+' fps';frames=0;lastHUD=now;}
    }catch(e){console.error(e);stop('Rendering stopped',e.message);}
  }
  document.querySelector('#pads').hidden=false;status.hidden=true;hud.hidden=false;controls.inert=false;renderer.setAnimationLoop(frame);
}
start().catch(e=>{console.error(e);stop('Scene initialization failed',e.message);});
