import {course,roadOffset} from './course.mjs';
import {railOffsets,railHalfWidth} from './guardrails.mjs';
import {trackPosition} from './vehicle.mjs';

const walkerRadius=.28;
const carHalfWidth=.92+walkerRadius,carHalfLength=2.03+walkerRadius;
const outerEdge=railOffsets[0]+railHalfWidth+walkerRadius;
const innerEdge=railOffsets[1]-railHalfWidth-walkerRadius;

function fromCar(car,right,forward){
  const sin=Math.sin(car.heading),cos=Math.cos(car.heading);
  return {x:car.x+right*cos+forward*sin,z:car.z+right*sin-forward*cos};
}

function toCar(car,point){
  const sin=Math.sin(car.heading),cos=Math.cos(car.heading);
  const dx=point.x-car.x,dz=point.z-car.z;
  return {right:dx*cos+dz*sin,forward:dx*sin-dz*cos};
}

export function parkedAccess(car){
  // Prefer the driver side, then the passenger side when parked against a rail.
  const locations=[[-carHalfWidth-.18,.18,'driver’s door'],[carHalfWidth+.18,.18,'passenger door'],
    [0,-carHalfLength-.18,'rear of the car'],[0,carHalfLength+.18,'front of the car']];
  for(const [right,forward,label] of locations){
    const point=fromCar(car,right,forward);
    const offset=roadOffset(point.x,point.z);
    if(offset>=outerEdge&&offset<=innerEdge)return {...point,label};
  }
  const point=course(car.s,Math.max(outerEdge,Math.min(innerEdge,car.offset)));
  return {...point,label:'parked car'};
}

// Resolve the short walking step along the two axes of the parked car.
function stopAtFace(from,to,other,half,otherHalf){
  if(Math.abs(other)>=otherHalf)return to;
  const skin=.001;
  if(from<=-half+skin)return Math.min(to,-half-skin);
  if(from>=half-skin)return Math.max(to,half+skin);
  return to;
}

export function walkPosition(previous,target,car){
  const start=toCar(car,previous),end=toCar(car,target);
  const right=stopAtFace(start.right,end.right,start.forward,carHalfWidth,carHalfLength);
  const forward=stopAtFace(start.forward,end.forward,right,carHalfLength,carHalfWidth);
  const point=fromCar(car,right,forward);
  const {s,offset}=trackPosition(point.x,point.z);
  return {s,offset:Math.max(outerEdge,Math.min(innerEdge,offset))};
}
