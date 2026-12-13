import {atan,float,mix,smoothstep} from 'three/tsl';
import {coefficient,whiteSheeting} from '../photometry.mjs';

const degrees=180/Math.PI;

function interpolate(axis,values,angle){
  const segment=(i)=>mix(values[i],values[i+1],
    angle.sub(axis[i]).div(axis[i+1]-axis[i]).clamp(0,1));
  return angle.lessThanEqual(axis[1]).select(segment(0),segment(1));
}

export function signReturnNode(incoming,view,normal,illuminance){
  const observation=atan(incoming.cross(view).length(),incoming.dot(view)).mul(degrees);
  const incidence=normal.dot(incoming),visible=normal.dot(view);
  const entrance=atan(normal.cross(incoming).length(),incidence).mul(degrees);
  const {rows,tail}=whiteSheeting;
  const value=interpolate(whiteSheeting.observation,
    rows.map(row=>interpolate(whiteSheeting.entrance,row,entrance)),observation);
  const falloff=observation.sub(1).max(0).div(-tail).exp()
    .mul(float(1).sub(smoothstep(40,85,entrance)));
  return incidence.greaterThan(0).and(visible.greaterThan(0)).select(
    illuminance.mul(value,falloff).div(visible.max(.000001)),float(0));
}

export function signSample(point,normal,eye,lamp,illuminance){
  const incoming=lamp.clone().sub(point);
  const distance=incoming.length();
  incoming.normalize();
  const view=eye.clone().sub(point).normalize();
  const angle=(a,b)=>Math.atan2(a.clone().cross(b).length(),a.dot(b))*degrees;
  const observation=angle(incoming,view),entrance=angle(normal,incoming);
  const incidence=normal.dot(incoming),visible=normal.dot(view);
  const ra=incidence>0 ? coefficient('white',observation,entrance):0;
  return {distance,observation,entrance,illuminance,faceLux:illuminance*Math.max(0,incidence),
    ra,luminance:incidence>0&&visible>0 ? illuminance*ra/Math.max(visible,.000001):0,
    outside:observation<.2||observation>1||entrance<5||entrance>40};
}
