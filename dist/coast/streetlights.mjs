import * as T from 'three/webgpu';
import {cameraPosition,color,exp,float,fog,positionWorld,smoothstep,time,uniform,vec3} from 'three/tsl';

export const fixturePower=uniform(1);
const angle=1.12, penumbra=.32;
const nearby=Array.from({length:4},()=>({
  origin:uniform(new T.Vector3()),axis:uniform(new T.Vector3(0,-1,0))
}));

export function addRoadLight(scene,x,z,targetX,targetZ){
  const light=new T.SpotLight(0xffc38a,1250,30,angle,penumbra,2);
  light.name='Harbor streetlight';
  light.position.set(x,6.35,z);light.target.position.set(targetX,0,targetZ);
  scene.add(light,light.target);
  return light;
}

export function followRoadLights(lights,scene,lightweight){
  const ranked=lights.map(light=>({light,distance:0}));
  const proxies=lightweight?nearby.map(()=>addRoadLight(scene,0,0,0,0)):[];
  if(lightweight)for(const light of lights)scene.remove(light,light.target);
  return position=>{
    for(const entry of ranked)entry.distance=entry.light.position.distanceToSquared(position);
    ranked.sort((a,b)=>a.distance-b.distance);
    nearby.forEach((slot,i)=>{
      const light=ranked[i].light;
      slot.origin.value.copy(light.position);
      slot.axis.value.subVectors(light.target.position,light.position).normalize();
      if(lightweight){
        proxies[i].position.copy(light.position);
        proxies[i].target.position.copy(light.target.position);
      }
    });
  };
}

function beamAt(p,slot){
  const offset=p.sub(slot.origin),range=offset.length().max(.05);
  const cutoff=smoothstep(Math.cos(angle),Math.cos(angle*(1-penumbra)),offset.dot(slot.axis).div(range));
  return cutoff.mul(float(1).sub(smoothstep(7,18,range))).div(float(1).add(range.mul(range).mul(.04)));
}

export function roadLightAt(p){
  let sum=float(0);
  for(const slot of nearby)sum=sum.add(beamAt(p,slot));
  return sum.min(1).mul(fixturePower);
}

export function harborFog(density){
  const ray=positionWorld.sub(cameraPosition),distance=ray.length().max(.001),dir=ray.div(distance);
  const reach=distance.min(160), drift=time.mul(.085);
  // Sample a shallow layer along the visible segment. World-space waves carry
  // the bank slowly inland without making it follow the player's heading.
  let depth=float(0);
  for(const t of [.18,.50,.82]){
    const p=cameraPosition.add(dir.mul(reach,t));
    const banks=p.x.mul(.057).add(p.z.mul(.032),drift).sin()
      .add(p.z.mul(.075).sub(drift.mul(.67)).cos()).mul(.48).add(1.15);
    depth=depth.add(exp(p.y.max(0).mul(-.22)).mul(banks).add(.08));
  }
  const amount=float(1).sub(exp(depth.mul(reach,density,-1/3)));
  let amber=float(0);
  // Evaluate the portion of each illuminated column in front of this surface.
  // A point beneath the lens gives a stable approximation without a volume march.
  for(const slot of nearby){
    const center=slot.origin.add(slot.axis.mul(5));
    const along=center.sub(cameraPosition).dot(dir).clamp(0,distance);
    const sample=cameraPosition.add(dir.mul(along));
    const width=sample.sub(center).length();
    const source=beamAt(sample,slot).mul(exp(width.mul(width).mul(-.042)));
    amber=amber.add(source.mul(smoothstep(0,4,distance),exp(along.mul(density).negate())));
  }
  // Keep scattered light additive and proportional to aerosol density.
  const glow=amber.mul(density,3.4,fixturePower);
  return fog(color(0x4a5864).add(vec3(1,.55,.23).mul(glow.div(amount.max(.001)))),amount);
}
