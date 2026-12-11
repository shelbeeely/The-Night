import * as T from 'three/webgpu';
import {atan,float,mix,smoothstep,texture,uniform,vec2,vec3} from 'three/tsl';
import {beamGrid,beamTextureData} from '../photometry.mjs';

function profile(type){
  const map=new T.DataTexture(beamTextureData(type),beamGrid.width,beamGrid.height);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}
const low=profile('low'),flash=profile('flash');
export const lamps=[0,1].map(()=>uniform(new T.Vector3()));
export const axes=[0,1].map(()=>uniform(new T.Vector3(0,0,-1)));
export const lampRight=uniform(new T.Vector3(1,0,0)),lampUp=uniform(new T.Vector3(0,1,0));
export const flashlight=uniform(0),power=[uniform(1),uniform(1)];

export function lampLux(position,i){
  const ray=position.sub(lamps[i]),dist=ray.length().max(.06);
  const along=ray.dot(axes[i]).div(dist);
  // atan(x,y) in TSL maps to WGSL atan2. The chart is in degrees.
  const forward=ray.dot(axes[i]).max(.001);
  const h=atan(ray.dot(lampRight),forward).mul(180/Math.PI);
  const v=atan(ray.dot(lampUp),forward).mul(180/Math.PI);
  const uv=vec2(h.div(2*beamGrid.horizontal),v.div(2*beamGrid.vertical)).add(.5);
  const onChart=float(1).sub(smoothstep(.47,.5,uv.x.sub(.5).abs().max(uv.y.sub(.5).abs())));
  const a=texture(low,uv).r,b=texture(flash,uv).r;
  const candela=mix(a.mul(a),b.mul(b),flashlight).mul(beamGrid.max);
  return candela.mul(power[i],onChart,smoothstep(0,.1,along),float(1).sub(smoothstep(105,135,dist))).div(dist.mul(dist).max(.8));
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
