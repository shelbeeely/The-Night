import {railOffsets,railWidth} from './guardrails.mjs';
import {asphaltHeight,roadRibbon,roadEdge,shoulderHeight,tireGrip} from './road-profile.mjs';
import {course,wrap,RADIUS,NORTH,SOUTH,STRAIGHT,LENGTH,roadOffset} from './course.mjs';

// Project onto the same analytic oval that generates the road mesh.
export function trackPosition(x,z){
  let s;
  if(z<NORTH)s=STRAIGHT+RADIUS*Math.atan2(NORTH-z,RADIUS-x);
  else if(z>SOUTH)s=2*STRAIGHT+Math.PI*RADIUS+RADIUS*Math.atan2(z-SOUTH,x-RADIUS);
  else s=x<RADIUS?SOUTH-z:STRAIGHT+Math.PI*RADIUS+z-NORTH;
  return {s:wrap(s),offset:roadOffset(x,z)};
}

export function makeVehicle(A){
  const config=new A.btDefaultCollisionConfiguration();
  const dispatcher=new A.btCollisionDispatcher(config);
  const broadphase=new A.btDbvtBroadphase(),solver=new A.btSequentialImpulseConstraintSolver();
  const world=new A.btDiscreteDynamicsWorld(dispatcher,broadphase,solver,config);
  const v=(x,y,z)=>new A.btVector3(x,y,z);
  const temp=v(0,0,0),rotation=new A.btQuaternion(0,0,0,1),pose=new A.btTransform();
  temp.setValue(0,-9.81,0);world.setGravity(temp);
  function box(x,y,z){temp.setValue(x,y,z);return new A.btBoxShape(temp);}
  function body(shape,mass,x,y,z,yaw=0){
    pose.setIdentity();temp.setValue(x,y,z);pose.setOrigin(temp);
    rotation.setValue(0,Math.sin(yaw/2),0,Math.cos(yaw/2));pose.setRotation(rotation);
    const motion=new A.btDefaultMotionState(pose);
    temp.setValue(0,0,0);if(mass)shape.calculateLocalInertia(mass,temp);
    const info=new A.btRigidBodyConstructionInfo(mass,motion,shape,temp);
    const result=new A.btRigidBody(info);world.addRigidBody(result);A.destroy(info);return result;
  }
  body(box(170,.5,190),0,30,-.62,0);
  const roadMesh=new A.btTriangleMesh();
  const corners=[v(0,0,0),v(0,0,0),v(0,0,0)];
  for(const [inner,outer,y,crowned] of [
    [-8,-roadEdge,shoulderHeight,false],[-roadEdge,roadEdge,0,true],[roadEdge,9,shoulderHeight,false]
  ]){
    const {vertices,indices}=roadRibbon(inner,outer,y,crowned);
    for(let i=0;i<indices.length;i+=3){
      for(let j=0;j<3;j++){
        const index=indices[i+j]*3;
        corners[j].setValue(vertices[index],vertices[index+1],vertices[index+2]);
      }
      roadMesh.addTriangle(...corners,false);
    }
  }
  corners.forEach(point=>A.destroy(point));
  body(new A.btBvhTriangleMeshShape(roadMesh,true,true),0,0,0,0);
  // Timber guardrails follow the verge, leaving the entire road width driveable.
  for(const offset of railOffsets){
    const count=80;
    for(let i=0;i<count;i++){
      const p=course(LENGTH*i/count,offset),q=course(LENGTH*(i+1)/count,offset);
      const dx=q.x-p.x,dz=q.z-p.z;
      body(box(railWidth/2,.4,Math.hypot(dx,dz)/2+.025),0,(p.x+q.x)/2,.4,(p.z+q.z)/2,Math.atan2(dx,dz));
    }
  }
  const chassis=body(box(.86,.29,2),1320,0,1,0);
  chassis.setActivationState(4);chassis.setDamping(.025,.18);
  const tuning=new A.btVehicleTuning(), raycaster=new A.btDefaultVehicleRaycaster(world);
  const car=new A.btRaycastVehicle(tuning,chassis,raycaster);car.setCoordinateSystem(0,1,2);world.addAction(car);
  const down=v(0,-1,0),axle=v(-1,0,0);
  for(const front of [true,false])for(const side of [-1,1]){
    temp.setValue(side*.78,.10,front?1.32:-1.32);
    const wheel=car.addWheel(temp,down,axle,.34,.33,tuning,front);
    wheel.set_m_suspensionStiffness(28);wheel.set_m_wheelsDampingRelaxation(3.3);
    wheel.set_m_wheelsDampingCompression(2.1);wheel.set_m_frictionSlip(2.4);wheel.set_m_rollInfluence(.12);
  }
  let steering=0,accumulator=0;
  function reset(s,offset){
    const p=course(s,offset),angle=Math.PI-p.yaw;
    pose.setIdentity();temp.setValue(p.x,.66+(Math.abs(offset)>roadEdge?shoulderHeight:asphaltHeight(p.x,p.z)),p.z);pose.setOrigin(temp);
    rotation.setValue(0,Math.sin(angle/2),0,Math.cos(angle/2));pose.setRotation(rotation);
    chassis.setCenterOfMassTransform(pose);chassis.getMotionState().setWorldTransform(pose);
    temp.setValue(0,0,0);chassis.setLinearVelocity(temp);chassis.setAngularVelocity(temp);chassis.clearForces();
    car.resetSuspension();steering=0;accumulator=0;
    for(let i=0;i<4;i++){car.applyEngineForce(0,i);car.setBrake(0,i);car.setSteeringValue(0,i);car.updateWheelTransform(i,true);}
  }
  function state(){
    const transform=chassis.getWorldTransform(),p=transform.getOrigin(),q=transform.getRotation();
    const x=p.x(),y=p.y(),z=p.z(),qx=q.x(),qy=q.y(),qz=q.z(),qw=q.w();
    const heading=Math.atan2(2*(qx*qz+qw*qy),-(1-2*(qx*qx+qy*qy)));
    return {x,y,z,qx,qy,qz,qw,heading,...trackPosition(x,z),speed:car.getCurrentSpeedKmHour()/3.6};
  }
  const step=1/60;
  const local=new Float32Array(5);
  function update(dt,pedal,stick,wetness=0,snow=0,surface){
    accumulator+=Math.min(dt,.1);
    while(accumulator+1e-9>=step){
      const p=state(),v=p.speed;
      const path=course(p.s),error=Math.atan2(Math.sin(p.heading-path.yaw),Math.cos(p.heading-path.yaw));
      const assist=v>0?(path.k*2.64-.12*(p.offset-1.56)-.78*error):0;
      const target=Math.max(-.52,Math.min(.52,assist*(1-Math.abs(stick))+stick*.53/(1+.043*Math.abs(v))));
      steering+=(target-steering)*(1-Math.exp(-8*step));
      const opposing=(v>.45&&pedal<0)||(v<-.45&&pedal>0);
      const thrust=opposing?0:pedal*(pedal>=0?2900:1250)*Math.max(0,1-Math.abs(v)/(pedal>=0?23:5));
      for(let i=0;i<4;i++){
        const angle=p.heading,across=i%2===0?.78:-.78,along=i<2?1.32:-1.32;
        const x=p.x+Math.cos(angle)*across+Math.sin(angle)*along;
        const z=p.z+Math.sin(angle)*across-Math.cos(angle)*along;
        let resistance=0;
        if(surface){
          surface.sample(x,z,local);
          const grip=tireGrip(roadOffset(x,z),Math.min(1,local[0]*4+local[3]*2),
            Math.min(1,local[1]*2+local[2]*1.65));
          const ice=Math.min(1,local[4]*4);
          car.getWheelInfo(i).set_m_frictionSlip(grip+(.075-grip)*ice);
          resistance=Math.min(1,Math.abs(v))*(local[1]*12+local[2]*5+local[3]*9);
          if(Math.abs(p.speed)>.35)surface.compact(x,z,step,surface.temperature);
        }else car.getWheelInfo(i).set_m_frictionSlip(tireGrip(roadOffset(x,z),wetness,snow));
        if(i<2)car.setSteeringValue(-steering,i);
        car.applyEngineForce(i>=2?thrust:0,i);
        car.setBrake(opposing?180*Math.abs(pedal):(Math.abs(pedal)<.02?3:0)+resistance,i);
      }
      world.stepSimulation(step,0);accumulator-=step;
    }
    return state();
  }
  function park(){
    temp.setValue(0,0,0);chassis.setLinearVelocity(temp);chassis.setAngularVelocity(temp);
    chassis.clearForces();steering=0;accumulator=0;
    for(let i=0;i<4;i++){car.applyEngineForce(0,i);car.setBrake(180,i);car.setSteeringValue(0,i);}
  }
  return {reset,update,state,park};
}
