import * as T from 'three/webgpu';
import {physical} from './materials.mjs';
import {wetSurface} from './rain.mjs';
import {lightSurface} from './headlamps.mjs';
import {cameraPosition,normalWorld,positionWorld,vec3} from 'three/tsl';

export function parkedCar(){
  const group=new T.Group();
  group.name='Parked car';
  group.visible=false;
  const paint=physical(0x334655,.26),glass=physical(0x17222c,.19);
  const rubber=physical(0x111315,.88),metal=physical(0x757e86,.34);
  const red=physical(0x54090b,.3);
  red.emissiveNode=vec3(.30,.018,.012);
  for(const material of [paint,glass,rubber,metal,red]){
    wetSurface(material);
    lightSurface(material,positionWorld,normalWorld,cameraPosition.sub(positionWorld).normalize(),
      material.colorNode,material.roughnessNode);
  }
  function block(x,y,z,width,height,length,material){
    const mesh=new T.Mesh(new T.BoxGeometry(width,height,length),material);
    mesh.position.set(x,y,z);group.add(mesh);
  }
  block(0,-.01,0,1.75,.53,4,paint);
  block(0,.18,-1.27,1.68,.15,1.28,paint);
  block(0,.23,1.21,1.68,.16,1.34,paint);
  const profile=new T.Shape();
  profile.moveTo(-1.02,.25);profile.lineTo(-.55,.77);profile.lineTo(.63,.77);
  profile.lineTo(1.28,.25);profile.closePath();
  const cabin=new T.ExtrudeGeometry(profile,{depth:1.43,bevelEnabled:false});
  cabin.rotateY(-Math.PI/2);cabin.translate(.715,0,0);
  group.add(new T.Mesh(cabin,glass));
  block(0,.785,.04,1.46,.045,1.22,paint);
  const courtesy=physical(0xf7dfb3,.45);
  courtesy.emissiveNode=vec3(.65,.42,.22);
  block(-.88,.045,-.19,.025,.05,.15,courtesy);
  block(.88,.045,-.19,.025,.05,.15,courtesy);
  for(const x of [-.66,.66])block(x,.08,2.012,.32,.095,.028,red);
  const tire=new T.CylinderGeometry(.33,.33,.20,32).rotateZ(Math.PI/2);
  const rim=new T.CylinderGeometry(.18,.18,.204,24).rotateZ(Math.PI/2);
  for(const x of [-.82,.82])for(const z of [-1.32,1.32]){
    for(const [geometry,material] of [[tire,rubber],[rim,metal]]){
      const mesh=new T.Mesh(geometry,material);
      mesh.position.set(x,-.33,z);group.add(mesh);
    }
  }
  return group;
}
