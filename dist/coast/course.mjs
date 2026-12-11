// Coordinates follow the center line. Heading zero points north (negative Z).
export const RADIUS=31, STRAIGHT=126, NORTH=-68, SOUTH=NORTH+STRAIGHT;
const ARC=Math.PI*RADIUS;
export const LENGTH=2*(STRAIGHT+ARC);
export const wrap=s=>((s%LENGTH)+LENGTH)%LENGTH;
export function course(s,offset=0) {
  let t=wrap(s),x,z,yaw,k=0;
  if(t<STRAIGHT) { x=0; z=SOUTH-t; yaw=0; }
  else if((t-=STRAIGHT)<ARC) {
    yaw=t/RADIUS; k=1/RADIUS;
    x=RADIUS*(1-Math.cos(yaw)); z=NORTH-RADIUS*Math.sin(yaw);
  } else if((t-=ARC)<STRAIGHT) {yaw=Math.PI;x=2*RADIUS;z=NORTH+t;}
  else {
    yaw=Math.PI+(t-STRAIGHT)/RADIUS; k=1/RADIUS;
    x=RADIUS*(1-Math.cos(yaw));z=SOUTH-RADIUS*Math.sin(yaw);
  }
  return {x:x+offset*Math.cos(yaw),z:z+offset*Math.sin(yaw),yaw,k};
}
export function roadOffset(x,z) {
  return RADIUS-Math.hypot(x-RADIUS,z-Math.max(NORTH,Math.min(SOUTH,z)));
}
export class Driver {
  constructor(){this.reset();}
  reset(){this.s=0;this.offset=1.56;this.angle=0;this.wheel=0;this.speed=0;this.laps=0;}
  step(dt,gas,brake,steer,walk,turn=0) {
    const path=course(this.s,this.offset);
    if(walk){
      // Move relative to the view and preserve world heading through bends.
      const forward=gas-brake, length=Math.max(1,Math.hypot(forward,steer));
      this.angle+=turn*2.25*dt;
      const along=(forward*Math.cos(this.angle)-steer*Math.sin(this.angle))*2.5/length;
      const across=(forward*Math.sin(this.angle)+steer*Math.cos(this.angle))*2.5/length;
      this.offset=Math.max(-7.4,Math.min(7.4,this.offset+across*dt));
      this.s+=along*dt/(1-this.offset*path.k);
      this.angle+=path.yaw-course(this.s,this.offset).yaw;
      this.angle=Math.atan2(Math.sin(this.angle),Math.cos(this.angle));
      this.speed=Math.hypot(along,across);
      this.wheel=0;
      return;
    } else {
      const v=this.speed;
      const acceleration=gas ? gas*(v<0 ? 7 : 3.7*(1-Math.max(v,0)/23)) :
        brake ? brake*(v>.05 ? -8.5 : -2.1*(1+Math.min(v,0)/4)) : 0;
      const drag=(.32+.0032*v*v)*(Math.abs(this.offset)>3.45 ? 4 : 1);
      const next=v+acceleration*dt;
      this.speed=Math.sign(next)*Math.max(0,Math.abs(next)-drag*dt);
      const curve=path.k/(1-this.offset*path.k);
      const assist=curve-.042*(this.offset-1.55)-.47*this.angle;
      const command=Math.atan(2.65*assist)+steer*(.45/(1+.10*Math.abs(v)));
      this.wheel+=(Math.max(-.52,Math.min(.52,command))-this.wheel)*(1-Math.exp(-5.5*dt));
      this.angle+=this.speed*(Math.tan(this.wheel)/2.65-curve*Math.cos(this.angle))*dt;
      this.angle=Math.max(-.84,Math.min(.84,this.angle));
      this.offset+=this.speed*Math.sin(this.angle)*dt;
    }
    this.offset=Math.max(-5.15,Math.min(5.15,this.offset));
    this.s+=this.speed*Math.cos(this.angle)*dt/(1-this.offset*path.k);
    this.laps=Math.max(this.laps,Math.floor(this.s/LENGTH));
  }
}
