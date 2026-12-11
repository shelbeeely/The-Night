// Clock runs in simulation seconds. Snow phase restarts while settled snow persists.
export class Weather {
  constructor(){
    this.mode='Rain';this.intensity=.32;this.phase=0;this.pack=0;this.timer=5;
    this.age=0;this.bearing=0;this.pulses=[];this.update(0);
  }
  select(mode){
    this.mode=mode;this.phase=0;this.timer=4+Math.random()*5;this.pulses=[];this.update(0);
  }
  update(dt){
    const snow=this.mode==='Snow',storm=this.mode==='Storm';
    this.phase=snow?this.phase+dt:0;
    const t=this.phase%41, ramp=Math.max(0,Math.min(1,(t-12)/6,(41-t)/8));
    this.gust=ramp*ramp*(3-2*ramp);
    this.pack+=((snow?1:0)-this.pack)*(-Math.expm1(-dt/(snow?32:18)));
    this.rain=storm?1:this.mode==='Rain'?this.intensity:0;
    this.density=snow?.34+.66*this.gust:Math.sqrt(this.rain);
    this.speed=snow?1.1+.8*this.gust:(1.1+5.2*this.rain**2)*(storm?1.42:1);
    this.wind=snow?.35+5.6*this.gust:.08+.09*this.speed**2;
    this.age+=dt;this.strike=null;
    if(storm && (this.timer-=dt)<=0){
      this.timer=6+Math.random()*9;this.age=0;
      const distance=220+Math.random()*2200,gain=1/(1+distance/550);
      this.strike={distance,gain,delay:distance/343};
      this.bearing+=(.22+.56*Math.random())*Math.PI*2;
      const peak=.45+gain;
      this.pulses=[[0,peak*.35],[.09,peak],[.19+Math.random()*.09,peak*.53]];
    }
    this.flash=0;
    for(const [t,a] of this.pulses)if(this.age>=t)this.flash+=a*Math.exp(-(this.age-t)/.085);
  }
}
