import * as T from 'three/webgpu';
import {float,mix,mx_noise_float,positionWorld,smoothstep,texture,vec2} from 'three/tsl';
import {NORTH,RADIUS,SOUTH} from './course.mjs';
import {grid,SurfaceState} from './surface-state.mjs';

export const roadWeather=new SurfaceState();
const map=new T.DataTexture(roadWeather.pixels,grid.width,grid.height);
map.minFilter=map.magFilter=T.LinearFilter;
map.needsUpdate=true;
const ice=new T.DataTexture(roadWeather.icePixels,grid.width,grid.height,T.RedFormat);
ice.minFilter=ice.magFilter=T.LinearFilter;
ice.needsUpdate=true;

function surfaceUV(){
  return positionWorld.xz.sub(vec2(grid.x,grid.z)).div(vec2(grid.width*grid.cell,grid.height*grid.cell));
}

export function localConditions(){
  return texture(map,surfaceUV());
}

export function localIce(){
  return texture(ice,surfaceUV()).r;

}

export function advanceRoadWeather(dt,weather){
  if(roadWeather.update(dt,weather)){map.needsUpdate=true;ice.needsUpdate=true;}
}

export function resetRoadWeather(water){
  roadWeather.reset(water);
  map.needsUpdate=true;ice.needsUpdate=true;
}


export function groundSnow(background){
  const p=positionWorld.xz;
  const x=p.x.sub(RADIUS),z=p.y.sub(p.y.clamp(NORTH,SOUTH));
  const offset=float(RADIUS).sub(x.mul(x).add(z.mul(z)).sqrt());
  const condition=localConditions();
  const pattern=mx_noise_float(p.mul(3.2)).mul(.12);
  const cover=smoothstep(.02,.84,condition.g.mul(float(4).add(pattern)).add(condition.b.mul(1.35),condition.a));
  const nearRoad=float(1).sub(smoothstep(7.6,10.8,offset.abs()));
  return mix(background,cover,nearRoad);
}
