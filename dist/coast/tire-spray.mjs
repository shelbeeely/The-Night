import * as T from 'three/webgpu';
import {attribute,float,mix,positionLocal,smoothstep,uniform,uv,vec3} from 'three/tsl';
import {asphaltHeight,roadEdge,shoulderHeight} from './road-profile.mjs';
import {roadOffset} from './course.mjs';

export function tireSpray(scene){
  const capacity=192,geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry());
  const centers=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  const life=new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage);
  const velocities=new Float32Array(capacity*3);
  const powder=new T.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('sprayCenter',centers);geometry.setAttribute('sprayLife',life);geometry.setAttribute('sprayPowder',powder);
  geometry.instanceCount=capacity;
  const right=uniform(new T.Vector3()),up=uniform(new T.Vector3());
  const snow=attribute('sprayPowder','float');
  const age=attribute('sprayLife','float').clamp(0,.5);
  const size=float(.045).add(float(.5).sub(age).mul(.24),snow.mul(.08));
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false});
  material.positionNode=attribute('sprayCenter','vec3').add(right.mul(positionLocal.x,size))
    .add(up.mul(positionLocal.y,size));
  material.colorNode=mix(vec3(.36,.43,.49),vec3(.66,.74,.82),snow);
  material.opacityNode=float(1).sub(smoothstep(.12,.5,uv().sub(.5).length())).mul(age,.48);
  const mesh=new T.Mesh(geometry,material);mesh.frustumCulled=false;scene.add(mesh);
  const orientation=new T.Quaternion();
  const sample=new Float32Array(4);
  let next=0,remainder=0;
  return function update(dt,camera,car,surface,weather){
    const speed=Math.abs(car?.speed??0);
    if(!car){
      if(mesh.visible)life.array.fill(0);
      mesh.visible=false;remainder=0;
      return;
    }
    camera.getWorldQuaternion(orientation);
    right.value.set(1,0,0).applyQuaternion(orientation);
    up.value.set(0,1,0).applyQuaternion(orientation);
    const fX=Math.sin(car.heading),fZ=-Math.cos(car.heading);
    const rX=Math.cos(car.heading),rZ=Math.sin(car.heading);
    remainder+=dt*Math.max(0,speed-1.2)*20;
    while(remainder>=1){
      remainder--;
      const side=(next%2)*2-1,axle=next%4<2?1.32:-1.32;
      const x=car.x+rX*side*.81+fX*axle,z=car.z+rZ*side*.81+fZ*axle;
      surface.sample(x,z,sample);
      const moisture=Math.min(1,sample[0]*4+sample[3]*2+sample[1]*2);
      if(Math.abs(roadOffset(x,z))<=roadEdge&&moisture>Math.random()){
        const i=next*3;
        centers.array.set([x,asphaltHeight(x,z)+.08,z],i);
        const loose=sample[1]*2>sample[0]*4+sample[3]*2;
        powder.array[next]=Number(loose);
        const outward=side*(.5+speed*(loose?.27:.19)),forward=car.speed*(loose?.36:.56);
        velocities.set([rX*outward+fX*forward+weather.windX*.32,.6+Math.random()*1.4,rZ*outward+fZ*forward+weather.windZ*.32],i);
        life.array[next]=(loose?.52:.36)+Math.random()*.14;
      }
      next=(next+1)%capacity;
    }
    let active=false;
    for(let i=0;i<capacity;i++){
      if(life.array[i]<=0)continue;
      const j=i*3;
      velocities[j+1]-=dt*(powder.array[i]?2.8:5);
      for(let axis=0;axis<3;axis++)centers.array[j+axis]+=velocities[j+axis]*dt;
      const x=centers.array[j],z=centers.array[j+2];
      const floor=Math.abs(roadOffset(x,z))>roadEdge?shoulderHeight:asphaltHeight(x,z);
      life.array[i]=centers.array[j+1]<=floor?0:Math.max(0,life.array[i]-dt);
      active=active||life.array[i]>0;
    }
    mesh.visible=active;
    if(active){centers.needsUpdate=true;life.needsUpdate=true;powder.needsUpdate=true;}
  };
}
