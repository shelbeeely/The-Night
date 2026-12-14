import * as T from 'three/webgpu';
import {attribute,float,positionLocal,smoothstep,uv,vec3} from 'three/tsl';
import {asphaltHeight,roadEdge,shoulderHeight} from './road-profile.mjs';
import {roadOffset} from './course.mjs';

// Roof envelopes use the harbor building dimensions used by the scene.
export function rainSurface(x,z,car){
  if(car){
    const dx=x-car.x,dz=z-car.z,s=Math.sin(car.heading),c=Math.cos(car.heading);
    if(Math.abs(dx*c+dz*s)<.86&&Math.abs(dx*s-dz*c)<1.03)return car.y+.69;
  }
  if(x>12&&x<28){
    const index=Math.round((z+83)/13);
    if(index>=0&&index<13){
      const center=index%2?18:22;
      if(Math.abs(x-center)<5.65&&Math.abs(z-(-83+index*13))<5.43){
        return 4.7+3*(.5+.5*Math.sin(index*7))+.92-(Math.abs(x-center)-2.7)*.34;
      }
    }
  }
  if(x<=-23.76&&x>=-53.51&&Math.abs(z+39)<1.6)return .26;
  const offset=roadOffset(x,z);
  if(Math.abs(offset)<=roadEdge)return asphaltHeight(x,z);
  if(offset>=-8&&offset<=9)return shoulderHeight;
  return x<-36?-.5:-.16;
}

export function rainImpacts(scene){
  const count=112,geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry());
  const position=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  const life=new T.InstancedBufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('impactCenter',position);geometry.setAttribute('impactLife',life);
  geometry.instanceCount=count;
  const remaining=attribute('impactLife','float'),progress=float(1).sub(remaining.div(.34));
  const radius=progress.mul(.24).add(.018);
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide});
  material.positionNode=attribute('impactCenter','vec3').add(vec3(positionLocal.x,0,positionLocal.y).mul(radius));
  const ring=uv().sub(.5).length().sub(.36).abs();
  material.colorNode=vec3(.62,.75,.84);
  material.opacityNode=float(1).sub(smoothstep(.025,.12,ring)).mul(remaining,.72);
  const mesh=new T.Mesh(geometry,material);mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  let next=0;
  return {
    hit(x,y,z){
      position.array.set([x,y+.013,z],next*3);life.array[next]=.34;next=(next+1)%count;
    },
    update(dt){
      let active=false;
      for(let i=0;i<count;i++){
        life.array[i]=Math.max(0,life.array[i]-dt);active=active||life.array[i]>0;
      }
      mesh.visible=active;
      if(active){position.needsUpdate=true;life.needsUpdate=true;}
    }
  };
}
