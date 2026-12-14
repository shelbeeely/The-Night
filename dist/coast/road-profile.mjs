import {course,LENGTH,roadOffset} from './course.mjs';

const wheelTracks=[-2.27,-.82,.82,2.27];
export const roadEdge=4.7;
export const shoulderHeight=.06;

export function asphaltHeight(x,z){
  const offset=roadOffset(x,z);
  const wheel=wheelTracks.reduce((depth,track)=>Math.max(depth,.021*Math.exp(-((offset-track)**2)/.048)),0);
  const serviceCut=.021*Math.exp(-((z+58)**2)/.09);
  return .052*(1-Math.min(1,Math.abs(offset)/4.7))-wheel-serviceCut;
}

// The renderer and Bullet use the same vertex positions and triangulation.
export function roadRibbon(inner,outer,y,crowned){
  const vertices=[],indices=[],steps=510;
  const strips=crowned?24:1;
  for(let i=0;i<=steps;i++){
    for(let j=0;j<=strips;j++){
      const p=course(i*LENGTH/steps,inner+(outer-inner)*j/strips);
      vertices.push(p.x,y+(crowned?asphaltHeight(p.x,p.z):0),p.z);
      if(i<steps&&j<strips){
        const a=i*(strips+1)+j,b=a+strips+1;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
    }
  }
  return {vertices,indices,steps,strips};
}

export function tireGrip(offset,wetness,snow){
  const gravel=Math.abs(offset)>roadEdge;
  const dry=gravel?.385:.54;
  const wet=gravel?.30:.33;
  const liquid=dry+(wet-dry)*wetness;
  return liquid+(.16-liquid)*snow;
}
