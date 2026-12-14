import * as T from 'three/webgpu';
import {positionWorld,texture,vec2} from 'three/tsl';
import {grid,SurfaceState} from './surface-state.mjs';

export const roadWeather=new SurfaceState();
const map=new T.DataTexture(roadWeather.pixels,grid.width,grid.height);
map.minFilter=map.magFilter=T.LinearFilter;
map.needsUpdate=true;

export function localConditions(){
  const uv=positionWorld.xz.sub(vec2(grid.x,grid.z)).div(vec2(grid.width*grid.cell,grid.height*grid.cell));
  return texture(map,uv);
}

export function advanceRoadWeather(dt,weather){
  if(roadWeather.update(dt,weather))map.needsUpdate=true;
}

export function resetRoadWeather(water){
  roadWeather.reset(water);
  map.needsUpdate=true;
}
