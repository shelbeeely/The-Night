import {rainImpacts,rainSurface} from './rain-impacts.mjs';
import * as T from 'three/webgpu';
import {attribute,float,mix,positionLocal,positionWorld,smoothstep,uniform,uv,vec3} from 'three/tsl';
import {lampLux} from './headlamps.mjs';
import {roadLightAt} from './streetlights.mjs';

// A single pool of camera-facing quads. Airborne centers remain in world space.
export function precipitation(scene){
  const impacts=rainImpacts(scene);
  const count=3600,geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry());
  const centers=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  const seeds=new T.InstancedBufferAttribute(Float32Array.from({length:count},()=>Math.random()),1);
  geo.setAttribute('dropCenter',centers);geo.setAttribute('dropSize',seeds);geo.instanceCount=0;
  const right=uniform(new T.Vector3()),up=uniform(new T.Vector3()),tail=uniform(new T.Vector3());
  const flakes=uniform(0),width=uniform(.01),length=uniform(.1);
  const size=attribute('dropSize','float').mul(.65).add(.62);
  const m=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide});
  m.positionNode=attribute('dropCenter','vec3').add(right.mul(positionLocal.x,width,size))
    .add(mix(tail,up,flakes).mul(positionLocal.y,length,size));
  const amber=roadLightAt(positionWorld);
  const beam=lampLux(positionWorld,0).add(lampLux(positionWorld,1)).mul(.028).clamp(0,1);
  m.colorNode=vec3(.35,.48,.63).add(vec3(.85,.83,.66).mul(beam),vec3(.7,.39,.15).mul(amber),flakes.mul(.45));
  m.opacityNode=float(1).sub(smoothstep(.24,.5,uv().sub(.5).length())).mul(float(.13).add(beam.mul(.45),amber.mul(.22),flakes.mul(.45)));
  const mesh=new T.Mesh(geo,m);mesh.frustumCulled=false;scene.add(mesh);
  const eye=new T.Vector3(),q=new T.Quaternion(),inv=new T.Quaternion(),p=new T.Vector3(),local=new T.Vector3();
  let active=0,elapsed=0;
  return function update(dt,camera,w,budget,car){
    camera.getWorldPosition(eye);camera.getWorldQuaternion(q);inv.copy(q).invert();
    right.value.set(1,0,0).applyQuaternion(q);up.value.set(0,1,0).applyQuaternion(q);
    tail.value.set(-w.windX*.65,w.speed,-w.windZ*.65).normalize();
    const snow=w.mode==='Snow',n=Math.round(Math.min(count,budget)*w.density);
    flakes.value=snow?1:0;width.value=snow?.043+.035*w.gust:.008+.009*w.rain;
    length.value=snow?width.value:.035+.019*w.speed;
    const h=Math.tan(camera.fov*Math.PI/360)/camera.zoom,b=h*camera.aspect;
    elapsed+=dt;
    for(let i=0;i<n;i++){
      const seed=seeds.array[i],rate=.76+.48*seed;
      p.fromArray(centers.array,i*3);
      const oldHeight=p.y,push=snow?.85:.38+.38*(1-seed);
      p.x+=dt*(w.windX*push+(snow?.5*Math.sin(elapsed+32*seed):0));
      p.y-=dt*w.speed*rate;p.z+=dt*w.windZ*push;
      const floor=p.y<12?rainSurface(p.x,p.z,car):-1;
      const hit=i<active&&p.y<=floor;
      if(hit&&!snow&&oldHeight>=floor&&i%4===0&&p.distanceToSquared(eye)<360)impacts.hit(p.x,floor,p.z);
      local.copy(p).sub(eye).applyQuaternion(inv);const z=-local.z;
      if(i>=active||hit||z<.65||z>42||Math.abs(local.x)>z*b*1.15||Math.abs(local.y)>z*h*1.15){
        const d=.75+Math.random()**1.25*40;
        local.set((Math.random()*2-1)*d*b,(Math.random()*2-1)*d*h,-d);
        p.copy(local).applyQuaternion(q).add(eye);
        const bottom=rainSurface(p.x,p.z,car);
        if(p.y<bottom+.08)p.y=bottom+.15+Math.random()*Math.min(d*h,5);
      }
      p.toArray(centers.array,i*3);
    }
    impacts.update(dt);
    active=n;geo.instanceCount=n;mesh.visible=n>0;
    if(n){centers.clearUpdateRanges();centers.addUpdateRange(0,n*3);centers.needsUpdate=true;}
  };
}
