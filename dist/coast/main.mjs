import {advanceRoadWeather,resetRoadWeather,roadWeather} from './road-weather.mjs';
import {wireFrameCapture} from './frame-capture.mjs';
import {FrameLimiter,ResolutionGovernor,drawingRatio,graphicsProfile,graphicsProfiles,startupGraphics,targetFps} from './graphics.mjs';
import * as T from 'three/webgpu';
import {updateGlass,resetGlass} from './windshield.mjs';
import {Weather} from './weather.mjs';
import {weatherAudio} from './weather-audio.mjs';
import {makeRain,surfaceWater} from './rain.mjs';
import {uniform} from 'three/tsl';
import {makeVehicle,trackPosition} from './vehicle.mjs';
import {attachStick} from './sticks.mjs';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import {surfaceTextures} from './surface-textures.mjs';
import {boulevard} from './world.mjs';
import {coverage} from './materials.mjs';
import {lunarLight} from './moonlight.mjs';
import {fixturePower} from './streetlights.mjs';
import {makeSky,skyFlash,cloudAmount,moonPhase,moonAltitude,moonTransmission,moonFlux,cloudOffset} from './sky.mjs';
import {pipeline} from './pipeline.mjs';
import {assetLoaders} from './loaders.mjs';
import {Driver,course,wrap,LENGTH} from './course.mjs';
import {lamps,axes,power,flashlight,highBeam,lampRight,lampUp,sampleDrivingBeam,setParkedOccluder} from './headlamps.mjs';
import {tireSpray} from './tire-spray.mjs';
import {parkedCar} from './parked-car.mjs';
import {NightDrive,routeStart,turnoutOffset} from './night-drive.mjs';
import {guardrailBlocks} from './guardrails.mjs';
import {signSample} from './sign-photometry.mjs';
import {parkedAccess,walkPosition} from './walking.mjs';
import {asphaltHeight,roadEdge,shoulderHeight} from './road-profile.mjs';
import {referenceStart} from './road-surface.mjs';

const stage=document.querySelector('#stage'),status=document.querySelector('#status'),hud=document.querySelector('#hud'),controls=document.querySelector('#controls');
let renderer, gui, frameCapture;
function stop(title,detail){
  frameCapture?.stop();
  document.querySelector('#pads').hidden=true;renderer?.setAnimationLoop(null);gui?.hide();controls.inert=true;hud.hidden=true;
  status.hidden=false;status.querySelector('h1').textContent=title;status.querySelector('p').textContent=detail;
  if(renderer) renderer.domElement.style.display='none';
  document.querySelector('#mobile-retry').hidden=false;
}
async function start(){
  const graphicsChoice=document.querySelector('#graphics-profile');
  let stored;
  try{stored=localStorage.getItem('alder-inlet-graphics');}catch{}
  const handheld=navigator.userAgentData?.mobile===true||matchMedia('(pointer: coarse) and (hover: none)').matches;
  const override=new URLSearchParams(location.search).get('graphics');
  const {choice,lightweight}=startupGraphics(stored??'auto',handheld,override);
  if(Object.hasOwn(graphicsProfiles,choice))graphicsChoice.value=choice;
  const params=new URLSearchParams(location.search);
  const sectorCulling=params.get('scenery')!=='baseline';
  const fixedResolution=params.has('fixed-resolution');
  const useWebGL=lightweight&&(params.get('backend')!=='webgpu'||!navigator.gpu);
  function retryWebGL(){
    if(!lightweight||useWebGL)return false;
    const url=new URL(location.href);
    url.searchParams.set('graphics','pixel');url.searchParams.set('backend','webgl');
    location.replace(url);
    return true;
  }
  if(!useWebGL&&!navigator.gpu){stop('WebGPU required','This browser does not expose WebGPU here. Open the scene over HTTPS in a WebGPU-enabled browser.');return;}
  renderer=new T.WebGPURenderer({antialias:false,powerPreference:'high-performance',forceWebGL:useWebGL});
  if(!useWebGL)renderer._getFallback=null;
  try{await renderer.init();}catch(e){if(!retryWebGL())stop('Renderer unavailable',e.message);return;}
  if(!useWebGL&&!renderer.backend.isWebGPUBackend)throw Error('WebGPU backend required.');
  if(renderer.backend.isWebGPUBackend)renderer.backend.device.lost.then(info=>{
    if(!retryWebGL())stop('GPU device lost',info.message||'Reload to request a new WebGPU device.');
  });
  renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    stop('Graphics context lost','Reload the page to restart the renderer.');
  });
  renderer.toneMapping=T.AgXToneMapping;renderer.toneMappingExposure=1.16;
  renderer.shadowMap.enabled=!lightweight;renderer.shadowMap.type=T.PCFSoftShadowMap;
  stage.prepend(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.09,750);
  const rig=new T.Group();scene.add(rig);rig.add(camera);
  const direction=uniform(new T.Vector3()),sky=makeSky(direction);scene.add(sky);
  const moon=new T.DirectionalLight(0x9bb6d5,.095), fill=new T.HemisphereLight(0x9ab7d0,0x383335,.11);
  moon.castShadow=!lightweight;moon.shadow.mapSize.set(1024,1024);moon.shadow.normalBias=.025;
  Object.assign(moon.shadow.camera,{left:-32,right:32,top:32,bottom:-32,near:.5,far:180});moon.shadow.camera.updateProjectionMatrix();
  scene.add(moon,moon.target,fill);
  const config={elevation:24,phase:0,moonLux:.24,fixtures:true,cloud:'Weather',puddles:coverage.value,haze:.021,bloom:.25,exposure:1.16};
  function moveMoon(){const e=T.MathUtils.degToRad(config.elevation);direction.value.set(-.36*Math.cos(e),Math.sin(e),-.933*Math.cos(e)).normalize();}
  moveMoon();
  const environment=new T.Scene();environment.add(makeSky(direction));
  const pmrem=lightweight?null:new T.PMREMGenerator(renderer);let env;
  function bake(){if(!pmrem)return;const next=pmrem.fromScene(environment,0,.1,700,{size:128});scene.environment=next.texture;env?.dispose();env=next;}
  bake();scene.environmentIntensity=.55;
  const surfaces=surfaceTextures(renderer);
  const {dockSign,density,updateStreetlights,setReflectionScale,setMeshDetail,updateScenery,visibleSectors}=boulevard(scene,surfaces.maps,lightweight,sectorCulling);
  const fixtures=scene.children.filter(object=>object.isPointLight||object.isSpotLight);
  const fixtureIntensity=fixtures.map(light=>light.intensity);
  sky.material.fog=true;
  const weather=new Weather(),audio=weatherAudio();
  const lightning=new T.DirectionalLight(0xe8eeff,0);
  scene.add(lightning,lightning.target);
  const options={weather:'Drizzle',sound:false,flashes:!matchMedia('(prefers-reduced-motion: reduce)').matches};
  let lastLook=NaN,lastAudio=-1,cloudTime=0,skyBakeAt=0;
  function refreshWeather(force=false){
    const look=weather.gust+weather.pack;
    const mode=weather.mode;
    const cloud={Clear:.06,Drizzle:.57,Rain:.75,Storm:.96,Snow:.82}[mode];
    const amount={Clear:0,Broken:.47,Overcast:1}[config.cloud]??cloud;
    const opening=.5+.32*Math.sin(cloudTime*.11)+.18*Math.sin(cloudTime*.23);
    const depth=amount**2*7*(.28+.72*opening);
    const light=lunarLight(config.phase,config.elevation,depth,config.moonLux);
    cloudAmount.value=amount;
    moonPhase.value=config.phase*Math.PI/180;moonAltitude.value=config.elevation>0?1:0;
    moonTransmission.value=light.transmission;
    moonFlux.value=light.phaseFlux;
    moon.intensity=light.directLux;
    fill.intensity=.018+light.diffuseLux;
    if(!force && Math.abs(lastLook-look)<.006)return;
    lastLook=look;
    density.value=config.haze*({Clear:.35,Drizzle:.8,Rain:1,Storm:1.8,Snow:1.15+weather.gust*2.8}[mode]);
  }
  const updateRain=makeRain(scene),updateSpray=tireSpray(scene);
  resetRoadWeather(.24);
  const beamRotation=new T.Quaternion(),flashRotation=new T.Quaternion();
  const pan=new T.Vector3(0,1,0);
  const loaders=assetLoaders(renderer);window.addEventListener('pagehide',()=>loaders.ktx.dispose(),{once:true});
  const wipers=uniform(1);
  const {post,glow,setAmbientOcclusion}=pipeline(renderer,scene,camera,wipers,lightweight);
  gui=new GUI({container:stage,title:'Lighting lab'});gui.close();
  function selectWeather(mode){
    weather.select(mode);audio.cancel();skyFlash.value=0;refreshWeather(true);bake();
  }
  const weatherControl=gui.add(options,'weather',['Clear','Drizzle','Rain','Storm','Snow']).name('Weather').onChange(selectWeather);
  gui.add(options,'sound').name('Weather audio').onChange(on=>audio.toggle(on).catch(console.error));
  gui.add(wipers,'value',{On:1,Off:0}).name('Wipers');
  gui.add(options,'flashes').name('Lightning flashes');
  function refreshSky(){refreshWeather(true);bake();}
  gui.add(config,'elevation',-15,85,.5).name('Moon elevation (°)').onChange(moveMoon).onFinishChange(refreshSky);
  gui.add(config,'phase',{Full:0,Quarter:90,Moonless:180}).name('Moon phase').onChange(refreshSky);
  gui.add(config,'cloud',['Weather','Clear','Broken','Overcast']).name('Cloud coverage').onChange(refreshSky);
  gui.add(config,'fixtures').name('Harbor lights').onChange(on=>{
    fixturePower.value=Number(on);
    fixtures.forEach((light,i)=>{light.intensity=on?fixtureIntensity[i]:0;});
  });
  refreshWeather(true);
  gui.add(config,'puddles',0,1,.01).name('Puddle coverage').onChange(v=>coverage.value=v);
  gui.add(weather,'rainSetting',0,40,.1).name('Rain (mm/h)').listen();
  gui.add(weather,'temperature',-15,15,.5).name('Road temperature (°C)').listen();
  gui.add(weather,'windSpeed',0,24,.25).name('Wind speed (m/s)');
  gui.add(weather,'windDirection',0,359,1).name('Wind heading (°)');
  gui.add(config,'haze',0,.045,.001).name('Coastal fog').onChange(()=>refreshWeather(true));
  if(!lightweight)gui.add(config,'bloom',0,1.4,.01).name('Neon bloom').onChange(v=>glow.strength.value=v);
  const exposureControl=gui.add(config,'exposure',.25,3,.01).name('AgX exposure').onChange(v=>renderer.toneMappingExposure=v);
  frameCapture=wireFrameCapture();
  if(handheld)for(const option of graphicsChoice.options)option.disabled=option.value==='balanced'||option.value==='high';
  const governor=new ResolutionGovernor();
  let graphics,pacingStart=0,pacingFrames=0;
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(drawingRatio(graphics,w,h,window.devicePixelRatio,governor.scale));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  function resetPacing(){
    pacingStart=0;pacingFrames=0;governor.clear();
  }
  function applyGraphics(){
    graphics=graphicsProfile(graphicsChoice.value,handheld);
    governor.reset();resetPacing();
    setAmbientOcclusion(graphics.aoScale,graphics.aoSamples);
    setReflectionScale(graphics.reflection);
    setMeshDetail(graphics.meshDetail);
    surfaces.setResolution(graphics.textureSize);
    resize();
  }
  graphicsChoice.onchange=()=>{
    try{localStorage.setItem('alder-inlet-graphics',graphicsChoice.value);}catch{}
    const next=startupGraphics(graphicsChoice.value,handheld,null);
    if(next.lightweight!==lightweight||override){
      const url=new URL(location.href);url.searchParams.delete('graphics');url.searchParams.delete('backend');location.replace(url);
    }else applyGraphics();
  };
  new ResizeObserver(()=>{resetPacing();resize();}).observe(stage);
  applyGraphics();
  document.addEventListener('visibilitychange',resetPacing);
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
  const vehicle=makeVehicle(physics),parked=parkedCar();
  scene.add(parked);
  const driver=new Driver(),held=new Set();let walking=false,lights=true,high=false;
  const leftPad=document.querySelector('#left-stick'),rightPad=document.querySelector('#right-stick');
  const left=attachStick(leftPad),right=attachStick(rightPad);
  let pitch=0,station=null,referenceMode='Clear',sampleDirty=false;
  const panel=document.querySelector('#photometry'),toggle=document.querySelector('#photometry-toggle');
  const stationChoice=document.querySelector('#photometry-station');
  const samplePoint=dockSign.localToWorld(new T.Vector3(0,(.5-10/256)*1.25,0));
  const sampleNormal=dockSign.getWorldDirection(new T.Vector3());
  const sampleEye=new T.Vector3(),inspectionRay=new T.Vector3();
  const route=new NightDrive(),objective=document.querySelector('#route-objective');
  const driveButton=document.querySelector('#night-drive');
  let notice='',parkedState,access,walkHeight=0,walkForward=0,walkSide=0;
  const footing=new Float32Array(5);
  function routePrompt(){
    const text=notice||{
      idle:'',
      outbound:'Follow the loop to the Public Dock sign. Stop in the marked bay on the right, then choose Walk.',
      inspect:'Use your flashlight to light the white border of the Public Dock sign.',
      reboard:'Sign checked. Return to the '+(access?.label??'parked car')+' and choose Drive.',
      return:'Follow the loop forward to the starting bay and stop inside it.',
      complete:'Night drive complete.'
    }[route.phase];
    if(objective.textContent!==text)objective.textContent=text;
    objective.hidden=!text;
    driveButton.textContent=route.phase==='idle'?'Start night drive':
      route.phase==='complete'?'Replay night drive':'End night drive';
  }
  function cancelRoute(){
    route.cancel();notice='';routePrompt();
  }
  function toggleDriveMode(){
    const car=vehicle.state();
    if(walking){
      const position=course(driver.s,driver.offset);
      if(!route.canDrive(Math.hypot(position.x-access.x,position.z-access.z))){
        notice=route.phase==='inspect'?'Aim the flashlight at the sign before returning.':'Move closer to the '+access.label+', then choose Drive.';
        routePrompt();return;
      }
      route.enterCar(car);
    }else{
      if(!route.canWalk(car)){
        notice=route.phase==='outbound'?'Stop inside the marked bay beside the Public Dock sign.':'Finish the return at the starting bay.';
        routePrompt();return;
      }
      route.exitCar();
    }
    notice='';switchMode();routePrompt();
  }
  driveButton.onclick=()=>{
    if(route.phase!=='idle'&&route.phase!=='complete'){cancelRoute();return;}
    if(walking)switchMode();
    leaveStation();route.start();notice='';
    setReferenceWeather('Rain');
    lights=true;high=false;refreshBeam();reset(routeStart,turnoutOffset);routePrompt();
  };
  function leaveStation(){
    station=null;panel.hidden=true;toggle.setAttribute('aria-expanded','false');
    exposureControl.enable();
  }
  function updatePhotometry(){
    camera.getWorldPosition(sampleEye);
    const rows=lamps.map((lamp,i)=>signSample(samplePoint,sampleNormal,sampleEye,lamp.value,sampleDrivingBeam(samplePoint,i)));
    const results=document.querySelector('#photometry-results');
    results.replaceChildren(...rows.map((row,i)=>{
      const tr=document.createElement('tr');
      const label=document.createElement('th');label.scope='row';label.textContent=i?'Right':'Left';tr.append(label);
      for(const [key,digits] of [['distance',2],['observation',3],['entrance',2],['illuminance',3],['faceLux',3],['ra',1],['luminance',2]]){
        const td=document.createElement('td');
        td.textContent=row[key].toFixed(digits)+(key==='ra'&&row.outside?' *':'');
        tr.append(td);
      }
      return tr;
    }));
    document.querySelector('#photometry-total').value=rows.reduce((sum,row)=>sum+row.luminance,0).toFixed(2);
    sampleDirty=false;
  }
  function release(){left.clear();right.clear();held.clear();}
  function reset(s=routeStart,offset=1.56){release();driver.reset();driver.s=s;driver.offset=offset;vehicle.reset(driver.s,driver.offset);pitch=0;}
  reset();
  function switchMode(){
    leaveStation();release();walking=!walking;driver.speed=0;driver.wheel=0;pitch=0;
    walkForward=walkSide=0;
    parked.visible=walking;
    document.querySelector('#high-beam').disabled=walking;
    if(walking){
      const p=vehicle.state();vehicle.park();parkedState=p;access=parkedAccess(p);
      parked.position.set(p.x,p.y,p.z);
      parked.quaternion.set(p.qx,p.qy,p.qz,p.qw);parked.rotateY(Math.PI);
      const exit=trackPosition(access.x,access.z);
      driver.s=exit.s;driver.offset=exit.offset;driver.angle=p.heading-course(exit.s).yaw;
      walkHeight=Math.abs(exit.offset)>roadEdge?shoulderHeight:asphaltHeight(access.x,access.z);
    }
    setParkedOccluder(parked);
    leftPad.dataset.axis=walking?'xy':'x';rightPad.dataset.axis=walking?'xy':'y';
    leftPad.querySelector('.legend').textContent=walking?'Move':'Steer';
    rightPad.querySelector('.legend').textContent=walking?'Look':'Gas / brake';
    document.querySelector('#travel').textContent=walking?'Drive':'Walk';
    document.querySelector('footer small').textContent=walking?'WASD to move · Arrows to look · E to drive':'WASD to drive · E to walk';
  }
  const reference=document.querySelector('#reference');
  function restartReference(mode){
    referenceMode=mode;
    if(walking)switchMode();
    lights=true;reset(station??referenceStart);sampleDirty=true;
    setReferenceWeather(mode);
    reference.value='';
  }
  function setReferenceWeather(mode){
    resetRoadWeather({Clear:0,Rain:.65,Storm:2.6}[mode]);
    cloudTime=0;cloudOffset.value.set(0,0,0);
    surfaceWater.value={Clear:0,Rain:.76,Storm:.98}[mode];
    weather.pack=0;resetGlass({Clear:0,Rain:.32,Storm:1}[mode]);config.exposure=1.16;renderer.toneMappingExposure=1.16;
    config.puddles=.54;coverage.value=.54;config.haze=.021;
    weatherControl.setValue(mode==='Rain'?'Drizzle':mode);gui.controllers.forEach(controller=>controller.updateDisplay());
  }
  reference.onchange=()=>{if(reference.value){cancelRoute();restartReference(reference.value);}};
  toggle.onclick=()=>{
    if(station!==null){leaveStation();return;}
    if(walking)switchMode();
    cancelRoute();station=Number(stationChoice.value);
    panel.hidden=false;toggle.setAttribute('aria-expanded','true');
    exposureControl.disable();
    restartReference(referenceMode);
  };
  stationChoice.onchange=()=>{
    station=Number(stationChoice.value);
    restartReference(referenceMode);
  };
  function toggleLights(){lights=!lights;sampleDirty=true;}
  function refreshBeam(){
    const button=document.querySelector('#high-beam');
    button.setAttribute('aria-pressed',String(high));
    document.querySelector('#photometry-beam').textContent=high?'Idealized high beam':'Idealized low beam';
    sampleDirty=true;
  }
  function toggleHighBeam(){if(!walking){high=!high;refreshBeam();}}
  document.querySelector('#high-beam').onclick=toggleHighBeam;
  document.querySelector('#travel').onclick=toggleDriveMode;
  function resetToFreeDrive(){cancelRoute();if(walking)switchMode();leaveStation();reset();}
  document.querySelector('#reset').onclick=resetToFreeDrive;
  function key(e,on){
    if(on && (gui.domElement.contains(e.target)||e.target.closest?.('select,input')))return;
    const k=e.key.toLowerCase();
    if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){
      e.preventDefault();if(on)held.add(k);else held.delete(k);
    }
    if(on&&!e.repeat){if(k==='e')toggleDriveMode();if(k==='f')toggleLights();if(k==='b')toggleHighBeam();if(k==='r')resetToFreeDrive();}
  }
  window.addEventListener('keydown',e=>key(e,true));window.addEventListener('keyup',e=>key(e,false));
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  const pair=(positive,negative)=>Number(held.has(positive))-Number(held.has(negative));
  const axis=v=>T.MathUtils.clamp(v,-1,1);
  const lampButton=document.createElement('button');lampButton.textContent='Lights';lampButton.onclick=toggleLights;controls.append(lampButton);
  const limiter=new FrameLimiter();
  let then=null,lastHUD=null,frames=0,firstFrame=true;
  document.addEventListener('visibilitychange',()=>{
    limiter.reset();then=null;lastHUD=null;frames=0;
  });
  function frame(now){
    if(!limiter.allow(now))return;
    try{
      const dt=then===null?0:Math.min(.05,Math.max(0,(now-then)/1000));then=now;
      const arrowsX=pair('arrowright','arrowleft'),arrowsY=pair('arrowup','arrowdown');
      const throttle=axis(pair('w','s')+(walking?left.axes.y:right.axes.y+arrowsY));
      const steer=axis(pair('d','a')+left.axes.x+(walking?0:arrowsX));
      if(walking)pitch=T.MathUtils.clamp(pitch+axis(right.axes.y+arrowsY)*1.5*dt,-1.05,1.05);
      if(station!==null&&(throttle||steer))leaveStation();
      if(walking?throttle||steer||right.axes.x||arrowsX:throttle||steer){
        if(notice){notice='';routePrompt();}
      }
      let movingCar;
      if(walking){
        const previous=course(driver.s,driver.offset);
        roadWeather.sample(previous.x,previous.z,footing);
        const ice=Math.min(1,footing[4]*4);
        const response=ice>.01?-Math.expm1(-dt*(15-11*ice)):1;
        const drag=1-Math.min(.38,footing[1]+footing[3]*.35);
        walkForward+=(throttle*drag-walkForward)*response;
        walkSide+=(steer*drag-walkSide)*response;
        driver.step(dt,Math.max(0,walkForward),Math.max(0,-walkForward),walkSide,true,axis(right.axes.x+arrowsX));
        const intended=course(driver.s,driver.offset);
        const corrected=walkPosition(previous,intended,parkedState);
        driver.s=corrected.s;driver.offset=corrected.offset;
        const p=course(driver.s,driver.offset);
        const heading=intended.yaw+driver.angle;
        driver.angle=Math.atan2(Math.sin(heading-p.yaw),Math.cos(heading-p.yaw));
        const floor=Math.abs(driver.offset)>roadEdge?shoulderHeight:asphaltHeight(p.x,p.z);
        walkHeight+=(floor-walkHeight)*(-Math.expm1(-dt*16));
        driver.speed=dt>0?Math.hypot(p.x-previous.x,p.z-previous.z)/dt:0;
        rig.position.set(p.x,walkHeight,p.z);rig.rotation.set(0,-heading,0);
      }else{
        const p=station===null?vehicle.update(dt,throttle,steer,0,0,roadWeather):vehicle.state();
        if(station===null)movingCar=p;
        driver.s=p.s;driver.speed=p.speed;
        if(route.phase==='return'){route.update(p);if(route.phase==='complete')routePrompt();}
        rig.position.set(p.x,p.y-.49,p.z);
        rig.quaternion.set(p.qx,p.qy,p.qz,p.qw);rig.rotateY(Math.PI);
      }
      camera.position.set(walking?0:-.32,walking?1.7:1.24,0);camera.rotation.x=pitch-.025;
      sky.position.copy(rig.position);moon.target.position.copy(rig.position);moon.position.copy(direction.value).multiplyScalar(80).add(rig.position);
      rig.getWorldQuaternion(beamRotation);
      if(walking)camera.getWorldQuaternion(beamRotation);
      lampRight.value.set(1,0,0).applyQuaternion(beamRotation);
      lampUp.value.set(0,1,0).applyQuaternion(beamRotation);
      flashlight.value=walking?1:0;highBeam.value=Number(!walking&&high);
      lamps.forEach((lamp,i)=>{
        lamp.value.set(walking?.23:(i?.69:-.69),walking?1.43:.69,walking?-.25:-1.6);
        rig.localToWorld(lamp.value);
        flashRotation.setFromAxisAngle(pan,walking?0:(i?.006:-.002));
        axes[i].value.set(0,0,-1).applyQuaternion(flashRotation).applyQuaternion(beamRotation);
        power[i].value=lights&&(!walking||i===0)?1:0;
      });
      if(route.phase==='inspect'&&lights){
        inspectionRay.subVectors(samplePoint,lamps[0].value);
        const distance=inspectionRay.length();
        if(distance>=1.5&&distance<=12&&inspectionRay.normalize().dot(axes[0].value)>.985
          &&inspectionRay.dot(sampleNormal)<0&&!guardrailBlocks(lamps[0].value,samplePoint)){
          route.inspect(true);notice='';routePrompt();
        }
      }
      if(station!==null&&sampleDirty)updatePhotometry();
      updateScenery(rig.position,now,renderer.domElement.height,camera.fov);
      updateStreetlights(rig.position);
      weather.update(dt);
      const drift=Math.hypot(weather.windX,weather.windZ);
      cloudTime+=dt*drift;
      cloudOffset.value.x+=dt*weather.windX*.012;
      cloudOffset.value.z+=dt*weather.windZ*.012;
      refreshWeather();
      if(drift>.1&&now-skyBakeAt>8000){bake();skyBakeAt=now;}
      if(weather.strike){
        lightning.target.position.copy(rig.position);
        lightning.position.set(Math.sin(weather.bearing)*60,38,Math.cos(weather.bearing)*60).add(rig.position);
      }
      const flash=options.flashes?weather.flash:0;
      lightning.intensity=flash*3.2;skyFlash.value=flash;
      if(weather.strike||now-lastAudio>=100){audio.update(weather);lastAudio=now;}
      if(movingCar)roadWeather.wake(movingCar,dt,weather);
      advanceRoadWeather(dt,weather);
      updateRain(dt,camera,weather,graphics.particles,walking?parkedState:movingCar);
      updateSpray(dt,camera,movingCar,roadWeather,weather);
      updateGlass(dt,weather.rain,walking,wipers.value);
      post.render();
      if(firstFrame){
        firstFrame=false;status.hidden=true;hud.textContent='Measuring frame rate…';hud.hidden=false;controls.inert=false;
        document.querySelector('#pads').hidden=false;
      }
      if(lastHUD===null)lastHUD=now;
      else frames++;
      if(frameCapture.active){
        frameCapture.frame(now,{
          profile:graphics.label,backend:useWebGL?'WebGL2':'WebGPU',weather:weather.mode,
          mode:station!==null?'photometry':walking?'walk':'drive',
          phase:route.phase,scale:Math.round(governor.scale*100),
          scenery:sectorCulling?'sectors':'baseline',fixedResolution,
          width:renderer.domElement.width,height:renderer.domElement.height
        },{
          triangles:renderer.info.render.triangles,
          drawCalls:renderer.info.render.drawCalls,
          visibleSectors:visibleSectors(camera)
        });
      }
      if(!pacingStart)pacingStart=now;
      else pacingFrames++;
      const seconds=(now-pacingStart)/1000;
      if(seconds>=1.2){
        if(!fixedResolution&&governor.sample(pacingFrames/seconds,Math.min(seconds,2.4),targetFps))resize();
        pacingStart=now;pacingFrames=0;
      }
      if(now-lastHUD>=1000){hud.textContent=(route.phase==='reboard'?Math.hypot(rig.position.x-access.x,rig.position.z-access.z).toFixed(1)+' m to car':walking?'WALK':'DRIVE')+'  ·  '+Math.round(Math.abs(driver.speed)*3.6)+' km/h  ·  '+Math.round(wrap(driver.s))+' / '+Math.round(LENGTH)+' m  ·  '+Math.round(frames*1000/(now-lastHUD))+' fps · '+graphics.label+' · '+Math.round(governor.scale*100)+'%';frames=0;lastHUD=now;}
    }catch(e){console.error(e);stop('Rendering stopped',e.message);}
  }
  status.querySelector('p').textContent='Rendering the first frame…';
  renderer.setAnimationLoop(frame);
}
start().catch(e=>{console.error(e);stop('Scene initialization failed',e.message);});
