import * as T from 'three/webgpu';
import {float, vec3, positionWorld, normalWorld, cameraPosition, mix, texture, smoothstep} from 'three/tsl';
import {course} from './course.mjs';
import {physical,standingWater} from './materials.mjs';

import {lamps,lampLux} from './headlamps.mjs';
import {signReturnNode} from './sign-photometry.mjs';
import {localConditions} from './road-weather.mjs';
import {surfaceWater} from './rain.mjs';

// Sign sheeting, painted beads and raised prisms have independent angular lobes.
function film(base,width,gain,kind="sign",whiteMask){
  const m=physical(0xffffff,.58),V=cameraPosition.sub(positionWorld).normalize();
  let sum=float(0),whiteReturn=float(0);
  for(let i=0;i<lamps.length;i++){
    const delta=lamps[i].sub(positionWorld),L=delta.normalize();
    const illuminance=lampLux(positionWorld,i);
    const separation=L.sub(V).length();
    const ret=separation.div(width).pow(2).add(1).pow(-1.5);
    const entrance=normalWorld.dot(L).max(0).pow(kind==="paint"?.38:1);
    sum=sum.add(illuminance.mul(ret,entrance,gain));
    if(whiteMask)whiteReturn=whiteReturn.add(signReturnNode(L,V,normalWorld,illuminance));
  }
  const conditions=localConditions();
  const waterLoss=kind==='paint'
    ?float(1).sub(conditions.r.mul(1.6).min(.40)).mul(float(1).sub(standingWater().mul(.92)))
    :float(1).sub(surfaceWater.mul(kind==='marker'?.08:.14));
  m.colorNode=base;m.emissiveNode=base.mul(sum,waterLoss,kind==='sign'?float(1):float(1).sub(conditions.g.add(conditions.b,conditions.a).mul(kind==='marker'?4:12).min(.96)));
  // 3M DG³ Table A Interstate Green (4097) minima are 10% of white
  // at each tabulated geometry. The model shares the same estimated tails.
  // Display scale maps modeled luminance into scene exposure.
  if(whiteMask)m.emissiveNode=mix(vec3(.31,1,.58).mul(.1),vec3(.94,1,.92),whiteMask).mul(whiteReturn,.002,waterLoss);
  return m;
}
export function beadPaint(color){
  // Relative white/yellow strength is an estimate pending product data.
  const white=color==='white';
  return film(white?vec3(.84,.85,.82):vec3(.72,.66,.43),.061,white?.18:.145,'paint');
}
export function addSigns(scene){
  let dockSign;
  for(const [s,title,sub] of [[146,'ALDER INLET','PUBLIC DOCK'],[230,'FOREST LOOP','NORTH SHORE'],[408,'TIDE FLATS','HARBOR ROAD']]){
    const c=document.createElement('canvas');c.width=512;c.height=256;
    function print(g,background,ink){
      g.fillStyle=background;g.fillRect(0,0,512,256);g.strokeStyle=ink;g.lineWidth=10;g.strokeRect(10,10,492,236);
      g.fillStyle=ink;g.textAlign='center';g.font='bold 62px sans-serif';g.fillText(title,256,108);g.font='42px sans-serif';g.fillText(sub,256,185);
    }
    print(c.getContext('2d'),'#12583d','#eff6e9');
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    let mask;
    if(s===146){
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
      print(canvas.getContext('2d'),'#000','#fff');
      mask=texture(new T.CanvasTexture(canvas)).r;
    }
    const p=course(s,5.1),sign=new T.Mesh(new T.PlaneGeometry(2.5,1.25),film(texture(map).rgb,.023,1.15,'sign',mask));
    if(mask)dockSign=sign;
    sign.position.set(p.x,2.35,p.z);
    sign.rotation.y=-p.yaw;
    const backing=new T.Mesh(new T.BoxGeometry(2.53,1.28,.038),physical(0x758084,.39));
    sign.add(backing);backing.position.z=-.024;
    const hardware=physical(0xbdc3bd,.32);
    const fastener=new T.CylinderGeometry(.034,.034,.018,6);
    for(const x of [-1.08,1.08])for(const y of [-.45,.45]){
      const bolt=new T.Mesh(fastener,hardware);bolt.rotation.x=Math.PI/2;
      bolt.position.set(x,y,.009);sign.add(bolt);
    }
    const pole=new T.Mesh(new T.BoxGeometry(.10,2.35,.10),physical(0x747b7a));
    pole.position.set(p.x-.09*Math.sin(-p.yaw),1.17,p.z-.09*Math.cos(p.yaw));
    scene.add(sign,pole);
  }
  return dockSign;
}

export function raisedReflector(){return film(vec3(1,.79,.32),.052,.88,'marker');}
