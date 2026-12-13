import {drainage} from './road-surface.mjs';
import {impactSlope,surfaceWater,snowPack} from './rain.mjs';
import * as T from 'three/webgpu';
import {cameraViewMatrix,positionWorld,mx_noise_float,smoothstep,mix,vec3,float,normalWorld,cameraPosition,reflector,uniform} from 'three/tsl';
export const coverage=uniform(.54);
export function standingWater(){
  const threshold=float(1).sub(coverage);
  return smoothstep(threshold.sub(.045),threshold.add(.055),drainage())
    .mul(smoothstep(.015,.1,coverage),smoothstep(.19,.85,surfaceWater));
}
export function wetRoad(scene){
  const p=positionWorld.xz,basins=drainage();
  const wet=standingWater();
  const film=surfaceWater.mul(float(1).sub(wet));
  const grain=mx_noise_float(p.mul(48)).mul(.20).add(.84).mul(mx_noise_float(p.mul(3)).mul(.14).add(.94));
  const m=new T.MeshPhysicalNodeMaterial();
  m.colorNode=mix(vec3(.052,.056,.061),vec3(.016,.022,.029),wet).mul(grain,float(1).sub(film.mul(.5)));
  m.roughnessNode=mix(mix(.65,.32,surfaceWater),.05,wet);
  m.userData.rainSurface='road';
  m.clearcoatNode=wet.add(film.mul(.55));
  m.clearcoatRoughnessNode=mix(.3,.05,wet);
  // Reflect actual facades and emissive fixtures into a quarter-width planar capture.
  // Schlick weighting keeps the reflection strongest at grazing angles.
  const mirror=reflector({resolutionScale:.35});
  mirror.target.rotation.x=-Math.PI/2;scene.add(mirror.target);
  const slope=impactSlope(p).mul(wet);
  m.clearcoatNormalNode=vec3(slope.x,.95,slope.y).normalize().transformDirection(cameraViewMatrix);
  mirror.uvNode=mirror.uvNode.add(slope.mul(.009));
  const facing=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs();
  const fresnel=float(1).sub(facing).pow(5).mul(.98).add(.02);
  m.emissiveNode=mirror.rgb.mul(wet,fresnel,.72);
  const snow=snowPack.mul(basins.mul(.3).add(.84)).clamp(0,1);
  m.colorNode=mix(m.colorNode,vec3(.74,.81,.89),snow);
  m.roughnessNode=mix(m.roughnessNode,.89,snow);
  m.clearcoatNode=m.clearcoatNode.mul(float(1).sub(snow));
  m.emissiveNode=m.emissiveNode.mul(float(1).sub(snow));
  return {material:m,setReflectionScale(scale){mirror.reflector.resolutionScale=scale;}};
}
export function physical(color,roughness=.64,surface='sealed'){
  const m=new T.MeshPhysicalNodeMaterial({color,roughness});
  m.userData.rainSurface=surface;
  return m;
}
