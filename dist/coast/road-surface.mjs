import {float,mx_noise_float,positionWorld,smoothstep} from 'three/tsl';
import {RADIUS,NORTH,SOUTH,roadOffset} from './course.mjs';
export const referenceStart=101;
const wheelTracks=[-2.27,-.82,.82,2.27,0];

export function asphaltHeight(x,z){
  const offset=roadOffset(x,z);
  const wheel=wheelTracks.slice(0,4).reduce((depth,track)=>Math.max(depth,.021*Math.exp(-((offset-track)**2)/.048)),0);
  const serviceCut=.021*Math.exp(-((z+58)**2)/.09);
  return .052*(1-Math.min(1,Math.abs(offset)/4.7))-wheel-serviceCut;
}

export function drainage(){
  const p=positionWorld.xz;
  const dx=positionWorld.x.sub(RADIUS);
  const dz=positionWorld.z.sub(positionWorld.z.clamp(NORTH,SOUTH));
  const lateral=float(RADIUS).sub(dx.mul(dx).add(dz.mul(dz)).sqrt());
  let tracks=float(0);
  for(const offset of wheelTracks)tracks=tracks.max(float(1).sub(smoothstep(.08,.32,lateral.sub(offset).abs())));
  const crossCut=float(1).sub(smoothstep(.10,.43,positionWorld.z.add(58).abs()));
  const patch=mx_noise_float(p.mul(.20)).mul(.25).add(.48);
  return patch.add(tracks.mul(.27),crossCut.mul(.26)).sub(float(1).sub(lateral.abs().div(4.7)).mul(.11));
}
