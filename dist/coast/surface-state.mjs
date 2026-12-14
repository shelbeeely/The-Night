import {roadOffset} from './course.mjs';
import {asphaltHeight,roadEdge} from './road-profile.mjs';

export const grid={x:-16,z:-114,width:376,height:872,cell:.25};
const {x,z,width,height,cell}=grid;
const length=width*height;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

export class SurfaceState {
  water=new Float32Array(length);
  snow=new Float32Array(length);
  packed=new Float32Array(length);
  slush=new Float32Array(length);
  ice=new Float32Array(length);
  icePixels=new Uint8Array(length);
  pixels=new Uint8Array(length*4);
  cells=[];
  active=new Uint8Array(length);
  elapsed=0;
  constructor(){
    const elevation=new Float32Array(length);
    for(let row=0;row<height;row++){
      for(let col=0;col<width;col++){
        const px=x+(col+.5)*cell,pz=z+(row+.5)*cell;
        const offset=roadOffset(px,pz),i=row*width+col;
        elevation[i]=asphaltHeight(px,pz)*1000;
        if(offset>=-11&&offset<=11.5){
          this.cells.push({i,px,pz,offset});
          this.active[i]=1;
        }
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
    this.water.fill(0);this.snow.fill(0);this.packed.fill(0);this.slush.fill(0);this.ice.fill(0);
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
      this.icePixels[i]=Math.round(clamp(this.ice[i]/1.5,0,1)*255);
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
    if(out.length>4){
      const data=this.icePixels;
      const a=data[i]*(1-fx)+data[j]*fx,b=data[i+next]*(1-fx)+data[j+next]*fx;
      out[4]=(a*(1-fz)+b*fz)/255;
    }
    return out;
  }
  indexAt(px,pz){
    const col=Math.floor((px-x)/cell),row=Math.floor((pz-z)/cell);
    if(col<0||col>=width||row<0||row>=height)return -1;
    const i=row*width+col;
    return this.active[i]?i:-1;
  }
  wake(car,dt,weather){
    const speed=Math.abs(car.speed);
    if(speed<2)return;
    const s=Math.sin(car.heading),c=Math.cos(car.heading),direction=Math.sign(car.speed);
    const shove=Math.min(.19,(speed-2)*dt*.08);
    for(const side of [-1,1]){
      for(const tail of [1.15,1.55,1.95,2.35]){
        const px=car.x+side*.84*c-tail*s*direction,pz=car.z+side*.84*s+tail*c*direction;
        const source=this.indexAt(px,pz);
        if(source<0||this.snow[source]<.001)continue;
        for(const reach of [.35,.65,1]){
          const to=this.indexAt(px+side*reach*c+weather.windX*.025,pz+side*reach*s+weather.windZ*.025);
          if(to<0||to===source)continue;
          const moved=this.snow[source]*shove*(1.2-reach);
          this.snow[source]-=moved;
          this.snow[to]+=moved;
        }
      }
    }
  }
  compact(px,pz,dt,temperature=0){
    const i=this.indexAt(px,pz);
    if(i<0)return;
    const mass=this.snow[i]*Math.min(1,dt*16);
    this.snow[i]-=mass;
    const previous=this.packed[i];
    this.packed[i]+=mass;
    if(temperature<0&&previous>.14){
      const glazed=previous*Math.min(.20,dt*.6*Math.min(2,1+this.slush[i]));
      this.packed[i]-=glazed;
      this.ice[i]+=glazed;
    }
  }
  update(dt,weather){
    this.temperature=weather.temperature;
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
    const snowing=w.mode==='Snow',temperature=w.temperature??(snowing?-3:6);
    this.flow.fill(0);this.drift.fill(0);
    for(const c of this.cells){
      const {i,px,pz,verge,gravel,basin}=c;
      const water=this.water[i]+w.rainRate*dt/3600;
      const runoff=Math.max(0,water-(.15+basin*.85))*Math.min(.7,dt*.6);
      this.flow[c.drain]+=runoff;
      const lake=Math.max(0,water-runoff-dt*(verge?.10:gravel?.035:.004)*(w.rainRate>0?.12:1));
      this.water[i]=lake;
      if(snowing)this.snow[i]+=(.025+w.gust*.06)*dt;
      if(this.snow[i]>.001){
        const downwind=roadOffset(px+dx*cell,pz+dz*cell);
        const sheltered=Math.abs(c.offset)>6.9&&Math.abs(downwind)>Math.abs(c.offset);
        const wetWeight=1/(1+this.water[i]*.8);
        const blown=this.snow[i]*move*wetWeight*(sheltered?.08:1);
        const toX=i+dx,toZ=i+dz*width;
        if(dx&&this.active[toX]){
          this.snow[i]-=blown*xWeight;
          this.drift[toX]+=blown*xWeight;
        }
        if(dz&&this.active[toZ]){
          this.snow[i]-=blown*(1-xWeight);
          this.drift[toZ]+=blown*(1-xWeight);
        }
        // Small downhill-independent diffusion softens the footprint without
        // washing away the larger lee-side drifts or packed wheel tracks.
        const spread=this.snow[i]*.025*dt;
        for(const neighbor of [i-1,i+1,i-width,i+width]){
          if(!this.active[neighbor])continue;
          this.snow[i]-=spread;
          this.drift[neighbor]+=spread;
        }
      }
      if(snowing){
        const slush=Math.min(this.snow[i],this.water[i]*dt*.18);
        this.snow[i]-=slush;this.water[i]-=slush;this.slush[i]+=2*slush;
      }
      if(temperature>0){
        const iceMelt=Math.min(this.ice[i],temperature*dt*.004);
        this.ice[i]-=iceMelt;this.water[i]+=iceMelt;
        const melt=Math.min(this.snow[i],dt*.035),packedMelt=Math.min(this.packed[i],dt*.018);
        this.snow[i]-=melt;this.packed[i]-=packedMelt;this.slush[i]+=melt+packedMelt;
        const drainage=Math.min(this.slush[i],dt*.025);
        this.slush[i]-=drainage;this.water[i]+=drainage;
      }else if(temperature<0){
        const fraction=Math.min(.12,-temperature*dt*.025);
        const liquid=this.water[i]*fraction,slush=this.slush[i]*fraction;
        this.water[i]-=liquid;this.slush[i]-=slush;this.ice[i]+=liquid+slush;
      }
    }
    for(const {i} of this.cells){this.water[i]+=this.flow[i];this.snow[i]+=this.drift[i];}
  }
}
