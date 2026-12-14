import {groundSnow} from './road-weather.mjs';
import {precipitation} from './precipitation.mjs';
import {cameraViewMatrix,float,normalWorldGeometry,positionWorld,
  mix,materialColor,materialRoughness,smoothstep,uniform,vec2,vec3} from 'three/tsl';

export const rainfall=uniform(.32);
// The scene opens partway through a shower. Airborne rain can stop immediately,
 // while the water already on the scenery evaporates more slowly.
export const surfaceWater=uniform(.76);
export const snowPack=uniform(0);
const clock=uniform(0),rainWindX=uniform(0),rainWindZ=uniform(0);
const phase=cell=>cell.dot(vec2(127.1,311.7)).sin().mul(4375.5453).fract();

// Use a tangent frame in world metres so differently sized meshes have the same
// bead scale. Move only selected drops down vertical faces; keep the others pinned.
const surfaces={
  sealed:{darken:.12,roughness:.16,coat:.85,beads:true},
  timber:{darken:.56,roughness:.37,coat:.44,beads:false},
  mineral:{darken:.49,roughness:.29,coat:.56,beads:false},
  foliage:{darken:.30,roughness:.24,coat:.66,beads:false}
};

export function wetSurface(material){
  const profile=surfaces[material.userData.rainSurface || 'sealed'];
  const n=normalWorldGeometry;
  const windward=n.x.mul(rainWindX).add(n.z.mul(rainWindZ)).negate().clamp(0,1);
  const exposure=smoothstep(-.52,.86,n.y).mul(.8).add(.10,windward.mul(.35)).min(1);
  const wet=surfaceWater.mul(exposure);
  const base=material.colorNode || materialColor;
  const dryRoughness=material.roughnessNode || materialRoughness;
  material.colorNode=base.mul(float(1).sub(wet.mul(profile.darken)));
  material.roughnessNode=mix(dryRoughness,dryRoughness.min(profile.roughness),wet);
  const film=wet.mul(profile.coat);
  material.clearcoatNode=film;
  material.clearcoatRoughnessNode=mix(.26,.055,wet);
  const foliage=material.userData.rainSurface==='foliage';
  const face=foliage?n.y.abs():n.y;
  const settled=(material.userData.ground?groundSnow(snowPack):snowPack).mul(smoothstep(.04,.69,face));
  material.colorNode=mix(material.colorNode,vec3(.73,.82,.91),settled);
  material.roughnessNode=mix(material.roughnessNode,.88,settled);
  material.clearcoatNode=film.mul(float(1).sub(settled));
  if(material.emissiveNode)material.emissiveNode=material.emissiveNode.mul(float(1).sub(settled));
  if(!profile.beads)return material;
  const wall=n.y.abs().lessThan(.72);
  const u=wall.select(vec3(0,1,0).cross(n),vec3(1,0,0).sub(n.mul(n.x))).normalize();
  const v=n.cross(u).normalize();
  const uv=vec2(positionWorld.dot(u),positionWorld.dot(v)).mul(21);
  const column=phase(vec2(uv.x.floor(),3));
  const slide=column.greaterThan(.84).select(clock.mul(.39),float(0));
  const grid=uv.add(vec2(0,wall.select(slide,float(0))));
  const id=grid.floor(), random=phase(id);
  const center=vec2(random,phase(id.add(37))).mul(.46).add(.27);
  const shape=vec2(1,wall.select(.69,1));
  const d=grid.fract().sub(center).mul(shape);
  const radius=random.mul(.10).add(.085);
  const cap=float(1).sub(smoothstep(radius.mul(.48),radius,d.length()));
  const footprint=uv.fwidth().length();
  const weight=cap.mul(wet,float(1).sub(smoothstep(.09,.40,footprint)),smoothstep(-.1,.1,n.y.add(.16)));
  const perturbed=n.add(u.mul(d.x).add(v.mul(d.y)).mul(weight.div(radius).mul(1.8))).normalize();
  material.clearcoatNode=film.add(weight).min(1).mul(float(1).sub(settled));
  material.clearcoatRoughnessNode=float(.055);
  material.clearcoatNormalNode=perturbed.transformDirection(cameraViewMatrix);
  return material;
}

export function impactSlope(p){
  // An impact expands and fades before reaching its cell boundary.
  const grid=p.mul(4.2),id=grid.floor(),seed=phase(id);
  const local=grid.fract().sub(vec2(seed,phase(id.add(21))).mul(.22).add(.39));
  const age=clock.mul(.94).add(seed.mul(17)).fract(),r=local.length();
  const wave=r.sub(age.mul(rainfall.mul(.19).add(.16))).div(.037);
  const slope=wave.mul(wave.mul(wave).mul(-1).exp(),float(1).sub(age),rainfall.mul(rainfall));
  return local.div(r.max(.001)).mul(slope,float(1).sub(smoothstep(.025,.24,grid.fwidth().length())));
}

export function makeRain(scene){
  const updateParticles=precipitation(scene);
  return function update(dt,camera,w,particleBudget,car){
    rainfall.value=w.rain;snowPack.value=w.pack;
    rainWindX.value=w.windX/12;rainWindZ.value=w.windZ/12;
    const target=1-Math.exp(-4.5*w.rain);
    const seconds=target>surfaceWater.value?8:52;
    surfaceWater.value+=(target-surfaceWater.value)*(-Math.expm1(-dt/seconds));
    clock.value+=dt;updateParticles(dt,camera,w,particleBudget,car);
  };
}
