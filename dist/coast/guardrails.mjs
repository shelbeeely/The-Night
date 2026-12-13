import {RADIUS,NORTH,SOUTH} from './course.mjs';

export const railOffsets=[-7.8,8.1];
export const railHeight=.63,railDepth=.33,railWidth=.22;
export const railBottom=railHeight-railDepth/2,railTop=railHeight+railDepth/2;

// Each rail is modeled as a continuous band around the oval. The rounded
// corners follow the same centerline as the individual rendered timbers.
export const railRadii=railOffsets.map(offset=>RADIUS-offset);
export const railHalfWidth=railWidth/2;

export function guardrailBlocks(origin,target){
  const dx=target.x-origin.x,dy=target.y-origin.y,dz=target.z-origin.z;
  const safeY=Math.sign(dy||1)*Math.max(Math.abs(dy),.000001);
  const a=(railBottom-origin.y)/safeY,b=(railTop-origin.y)/safeY;
  const first=Math.max(.001,Math.min(a,b)),last=Math.min(.995,Math.max(a,b));
  if(first>=last)return false;
  const x=origin.x+dx*first,z=origin.z+dz*first;
  const vx=dx*(last-first),vz=dz*(last-first);
  const length=Math.max(vx*vx+vz*vz,.000001);
  const clamp=t=>Math.min(1,Math.max(0,t));
  const distance=t=>{
    const pz=z+t*vz;
    return (x+t*vx-RADIUS)**2+(pz-Math.min(SOUTH,Math.max(NORTH,pz)))**2;
  };
  const nearCenter=(end)=>distance(clamp(((RADIUS-x)*vx+(end-z)*vz)/length));
  const start=distance(0),end=distance(1);
  const axis=distance(clamp((RADIUS-x)/(Math.sign(vx||1)*Math.max(Math.abs(vx),.000001))));
  const min=Math.min(start,end,axis,nearCenter(NORTH),nearCenter(SOUTH));
  const max=Math.max(start,end);
  return railRadii.some(radius=>min<=(radius+railHalfWidth)**2&&max>=(radius-railHalfWidth)**2);
}
