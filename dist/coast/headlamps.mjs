import * as T from 'three/webgpu';
import {Fn,If,atan,float,mix,smoothstep,texture,uniform,vec2,vec3} from 'three/tsl';
import {guardrailVisibility} from './guardrail-shader.mjs';
import {beamGrid,beamTextureData,sampledBeamLux} from '../photometry.mjs';

const beamData=beamTextureData('low');
for(const [channel,type] of [[1,'high'],[2,'flash']]){
  const data=beamTextureData(type);
  for(let i=0;i<data.length;i+=4)beamData[i+channel]=data[i];
}
const beamAtlas=new T.DataTexture(beamData,beamGrid.width,beamGrid.height);
beamAtlas.minFilter=beamAtlas.magFilter=T.LinearFilter;
beamAtlas.needsUpdate=true;
export const lamps=[0,1].map(()=>uniform(new T.Vector3()));
export const axes=[0,1].map(()=>uniform(new T.Vector3(0,0,-1)));
export const lampRight=uniform(new T.Vector3(1,0,0)),lampUp=uniform(new T.Vector3(0,1,0));
export const flashlight=uniform(0),highBeam=uniform(0),power=[uniform(1),uniform(1)];

const parkedActive=uniform(false);
const parkedCenter=uniform(new T.Vector3());
const parkedAxes=[0,1,2].map(()=>uniform(new T.Vector3()));
const parkedRotation=new T.Quaternion();

export function setParkedOccluder(car){
  parkedActive.value=car.visible;
  if(!car.visible)return;
  car.getWorldPosition(parkedCenter.value);
  car.getWorldQuaternion(parkedRotation);
  parkedAxes.forEach((axis,i)=>axis.value.set(0,0,0).setComponent(i,1).applyQuaternion(parkedRotation));
}

function parkedLocal(point){
  return vec3(point.dot(parkedAxes[0]),point.dot(parkedAxes[1]),point.dot(parkedAxes[2]));
}

function intersectsBox(origin,ray,lower,upper){
  // Finite segment slab intersection. A small epsilon handles parallel rays.
  const safe=mix(ray.min(-.00001),ray.max(.00001),ray.step(0));
  const a=lower.sub(origin).div(safe),b=upper.sub(origin).div(safe);
  const entry=a.min(b),exit=a.max(b);
  const near=entry.x.max(entry.y).max(entry.z).max(.0001);
  const far=exit.x.min(exit.y).min(exit.z).min(.995);
  return near.lessThan(far);
}

const parkedVisibility=Fn(([origin,ray])=>{
  const visible=float(1).toVar();
  If(parkedActive,()=>{
    const local=parkedLocal(origin.sub(parkedCenter));
    const vector=parkedLocal(ray);
    const body=intersectsBox(local,vector,vec3(-.875,-.275,-2),vec3(.875,.265,2));
    const cabin=intersectsBox(local,vector,vec3(-.715,.265,-.85),vec3(.715,.77,1));
    // Let the lamp illuminate the surface it hits. Only mask points beyond the car.
    const target=local.add(vector).abs();
    const onCar=target.x.lessThan(.92).and(target.y.lessThan(.82)).and(target.z.lessThan(2.03));
    visible.assign(body.or(cabin).and(onCar.not()).select(0,1));
  });
  return visible;
});

export function lampLux(position,i){
  const ray=position.sub(lamps[i]),dist=ray.length().max(.06);
  const along=ray.dot(axes[i]).div(dist);
  // atan(x,y) in TSL maps to WGSL atan2. The chart is in degrees.
  const forward=ray.dot(axes[i]).max(.001);
  const h=atan(ray.dot(lampRight),forward).mul(180/Math.PI);
  const v=atan(ray.dot(lampUp),forward).mul(180/Math.PI);
  const uv=vec2(h.div(2*beamGrid.horizontal),v.div(2*beamGrid.vertical)).add(.5);
  const onChart=float(1).sub(smoothstep(.47,.5,uv.x.sub(.5).abs().max(uv.y.sub(.5).abs())));
  const beam=texture(beamAtlas,uv);
  const candela=mix(mix(beam.r.mul(beam.r),beam.g.mul(beam.g),highBeam),beam.b.mul(beam.b),flashlight).mul(beamGrid.max);
  return candela.mul(power[i],parkedVisibility(lamps[i],ray),guardrailVisibility(lamps[i],ray),onChart,smoothstep(0,.1,along),float(1).sub(smoothstep(105,135,dist))).div(dist.mul(dist).max(.8));
}

export function sampleDrivingBeam(point,i){
  const ray=point.clone().sub(lamps[i].value);
  const distance=Math.max(.06,ray.length()),forward=ray.dot(axes[i].value);
  const h=Math.atan2(ray.dot(lampRight.value),Math.max(.001,forward))*180/Math.PI;
  const v=Math.atan2(ray.dot(lampUp.value),Math.max(.001,forward))*180/Math.PI;
  return sampledBeamLux(beamData,h,v,distance,forward/distance,power[i].value,highBeam.value?1:0);
}

export function lightSurface(material,position,normal,view,base,roughness){
  let light=vec3(0);
  for(let i=0;i<lamps.length;i++){
    const incoming=lamps[i].sub(position).normalize();
    const incidence=normal.dot(incoming).max(0);
    const half=incoming.add(view).normalize();
    const gloss=float(1).sub(roughness).clamp(0,1);
    const highlight=normal.dot(half).max(0).pow(gloss.mul(94).add(7))
      .mul(gloss.mul(.027).add(.007));
    light=light.add(base.mul(.045).add(highlight).mul(lampLux(position,i),incidence));
  }
  material.emissiveNode=(material.emissiveNode||vec3(0)).add(light.mul(vec3(1,.91,.77)));
}
