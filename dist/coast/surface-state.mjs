import {roadOffset} from './course.mjs';
import {asphaltHeight,roadEdge} from './road-profile.mjs';

export const grid={x:-12,z:-110,width:344,height:840,cell:.25};
const {x,z,width,height,cell}=grid;
const length=width*height;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

export class SurfaceState {
  water=new Float32Array(length);
  snow=new Float32Array(length);
  packed=new Float32Array(length);
  slush=new Float32Array(length);
  pixels=new Uint8Array(length*4);
  cells=[];
  elapsed=0;
  constructor(){
    const elevation=new Float32Array(length);
    for(let row=0;row<height;row++){
      for(let col=0;col<width;col++){
        const px=x+(col+.5)*cell,pz=z+(row+.5)*cell;
        const offset=roadOffset(px,pz),i=row*width+col;
        elevation[i]=asphaltHeight(px,pz)*1000;
        if(offset>=-8&&offset<=9)this.cells.push({i,px,pz,offset});
      }
    }
    for(const c of this.cells){
      const {i,offset}=c;
      c.drain=i;
      let low=elevation[i];
      for(const j of [i-1,i+1,i-width,i+width]){
        if(elevation[j]<low){low=elevation[j];c.drain=j;}
      }
      c.gravel=Math.abs(offset)>roadEdge;
      c.verge=offset<-7.65||offset>7.95;
      c.basin=clamp((.052*(1-Math.min(1,Math.abs(offset)/roadEdge))*1000-elevation[i])/20,0,1);
    }
    this.flow=new Float32Array(length);
    this.drift=new Float32Array(length);
  }
  reset(water=0){
    this.water.fill(0);this.snow.fill(0);this.packed.fill(0);this.slush.fill(0);
    for(const c of this.cells)this.water[c.i]=water*(.35+.65*c.basin);
    this.elapsed=0;
    this.encode();
  }
  encode(){
    const bytes=this.pixels;
    for(const {i} of this.cells){
      bytes[4*i]=Math.round(clamp(this.water[i]/4,0,1)*255);
      bytes[4*i+1]=Math.round(clamp(this.snow[i]/8,0,1)*255);
      bytes[4*i+2]=Math.round(clamp(this.packed[i]/8,0,1)*255);
      bytes[4*i+3]=Math.round(clamp(this.slush[i]/4,0,1)*255);
    }
  }
  sample(px,pz,out){
    const gx=clamp((px-x)/cell-.5,0,width-1),gz=clamp((pz-z)/cell-.5,0,height-1);
    const col=Math.floor(gx),row=Math.floor(gz),fx=gx-col,fz=gz-row;
    const i=row*width+col,j=row*width+Math.min(col+1,width-1),next=Math.min(row+1,height-1)*width-row*width;
    for(let channel=0;channel<4;channel++){
      const data=this.pixels;
      const a=data[4*i+channel]*(1-fx)+data[4*j+channel]*fx;
      const b=data[4*(i+next)+channel]*(1-fx)+data[4*(j+next)+channel]*fx;
      out[channel]=(a*(1-fz)+b*fz)/255;
    }
    return out;
  }
  compact(px,pz,dt){
    const col=Math.floor((px-x)/cell),row=Math.floor((pz-z)/cell);
    if(col<0||col>=width||row<0||row>=height)return;
    const i=row*width+col,mass=this.snow[i]*Math.min(1,dt*16);
    this.snow[i]-=mass;
    this.packed[i]+=mass;
  }
  update(dt,weather){
    this.elapsed+=dt;
    if(this.elapsed<.2)return false;
    this.elapsed-=.2;
    this.step(.2,weather);
    this.encode();
    return true;
  }
  step(dt,w){
    const dx=Math.sign(w.windX),dz=Math.sign(w.windZ),wind=Math.hypot(w.windX,w.windZ);
    const move=Math.min(.34,wind*.024)*dt;
    const xWeight=Math.abs(w.windX)/Math.max(.00001,Math.abs(w.windX)+Math.abs(w.windZ));
    const snowing=w.mode==='Snow';
    this.flow.fill(0);this.drift.fill(0);
    for(const c of this.cells){
      const {i,px,pz,verge,gravel,basin}=c;
      const water=this.water[i]+w.rainRate*dt/3600;
      const runoff=Math.max(0,water-(.15+basin*.85))*Math.min(.7,dt*.6);
      this.flow[c.drain]+=runoff;
      const lake=Math.max(0,water-runoff-dt*(verge?.10:gravel?.035:.004)*(w.rainRate>0?.12:1));
      this.water[i]=lake;
      if(snowing){
        this.snow[i]+=(.025+w.gust*.06)*dt;
        const downwind=roadOffset(px+dx*cell,pz+dz*cell);
        const sheltered=verge&&Math.abs(downwind)>Math.abs(c.offset);
        const blown=this.snow[i]*move*(sheltered?.08:1);
        this.snow[i]-=blown;
        this.drift[clamp(i+dx,0,length-1)]+=blown*xWeight;
        this.drift[clamp(i+dz*width,0,length-1)]+=blown*(1-xWeight);
        const slush=Math.min(this.snow[i],this.water[i]*dt*.18);
        this.snow[i]-=slush;this.water[i]-=slush;this.slush[i]+=2*slush;
      }else{
        const melt=Math.min(this.snow[i],dt*.035),packedMelt=Math.min(this.packed[i],dt*.018);
        this.snow[i]-=melt;this.packed[i]-=packedMelt;this.slush[i]+=melt+packedMelt;
        const drainage=Math.min(this.slush[i],dt*.025);
        this.slush[i]-=drainage;this.water[i]+=drainage;
      }
    }
    for(const {i} of this.cells){this.water[i]+=this.flow[i];this.snow[i]+=this.drift[i];}
  }
}
