import {LENGTH,wrap} from './course.mjs';

export const routeStart=88;
export const dockTurnout=140;
export const turnoutOffset=6.2;
const stopSpeed=.65;
const turnoutHalfLength=5;

function displacement(current,previous){
  return wrap(current-previous+LENGTH/2)-LENGTH/2;
}

function inTurnout(car,center){
  return Math.abs(displacement(car.s,center))<=turnoutHalfLength &&
    car.offset>=turnoutOffset-1.1 && car.offset<=turnoutOffset+.85 && Math.abs(car.speed)<=stopSpeed;
}

export class NightDrive {
  phase='idle';
  distance=0;
  previous=0;

  start(){
    this.phase='outbound';
    this.distance=0;
  }

  cancel(){
    this.phase='idle';
  }

  canWalk(car){
    return this.phase==='idle'||this.phase==='complete'||
      (this.phase==='outbound'&&inTurnout(car,dockTurnout));
  }

  exitCar(){
    if(this.phase==='outbound')this.phase='inspect';
  }

  inspect(inFlashlight){
    if(this.phase==='inspect'&&inFlashlight)this.phase='reboard';
  }

  canDrive(distance){
    return this.phase==='idle'||this.phase==='complete'||(this.phase==='reboard'&&distance<=1.5);
  }

  enterCar(car){
    if(this.phase!=='reboard')return;
    this.previous=car.s;
    this.distance=0;
    this.phase='return';
  }

  update(car){
    if(this.phase!=='return')return;
    this.distance+=displacement(car.s,this.previous);
    this.previous=car.s;
    if(this.distance>=LENGTH-(dockTurnout-routeStart)-12&&inTurnout(car,routeStart)){
      this.phase='complete';
    }
  }
}
