import {groundSnow,localConditions,localIce} from './road-weather.mjs';
import {impactSlope} from './rain.mjs';
import * as T from 'three/webgpu';
import {cameraViewMatrix,positionWorld,mx_noise_float,smoothstep,mix,vec3,float,normalMap,texture,uv,vec2,normalWorld,cameraPosition,reflector,uniform} from 'three/tsl';
export const coverage=uniform(.54);
export function standingWater(){
  return smoothstep(.12,.65,localConditions().r).mul(coverage.mul(1.7).min(1));
}
export function wetRoad(scene,maps,planar=true){
  const p=positionWorld.xz;
  const condition=localConditions(),wet=standingWater();
  const damp=smoothstep(.005,.12,condition.r.add(condition.a));
  const glaze=smoothstep(.012,.3,localIce());
  const film=damp.mul(float(1).sub(wet));
  const grain=mx_noise_float(p.mul(48)).mul(.20).add(.84).mul(mx_noise_float(p.mul(3)).mul(.14).add(.94));
  const m=new T.MeshPhysicalNodeMaterial();
  const aggregate=texture(maps.color).rgb.div(.318);
  m.normalNode=normalMap(texture(maps.normal),vec2(.32).mul(float(1).sub(wet.mul(.8))));
  m.colorNode=mix(vec3(.052,.056,.061),vec3(.016,.022,.029),wet).mul(mix(vec3(1),aggregate,.68),grain,float(1).sub(film.mul(.5)));
  m.roughnessNode=mix(mix(.65,.32,damp),.055,wet.max(glaze));
  m.userData.rainSurface='road';
  m.clearcoatNode=wet.add(film.mul(.55)).max(glaze.mul(.9));
  m.clearcoatRoughnessNode=mix(.3,.05,wet.max(glaze));
  // Reflect actual facades and emissive fixtures into a quarter-width planar capture.
  // Schlick weighting keeps the reflection strongest at grazing angles.
  const slope=impactSlope(p).mul(wet);
  m.clearcoatNormalNode=vec3(slope.x,.95,slope.y).normalize().transformDirection(cameraViewMatrix);
  const mirror=planar?reflector({resolutionScale:.35}):null;
  if(mirror){
    mirror.target.rotation.x=-Math.PI/2;scene.add(mirror.target);
    mirror.uvNode=mirror.uvNode.add(slope.mul(.009));
    const facing=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs();
    const fresnel=float(1).sub(facing).pow(5).mul(.98).add(.02);
    m.emissiveNode=mirror.rgb.mul(wet,fresnel,.72);
  }
  const snow=groundSnow(0).mul(float(1).sub(glaze.mul(.8)));
  m.colorNode=mix(m.colorNode,vec3(.033,.047,.065),glaze.mul(.66));
  m.colorNode=mix(m.colorNode,vec3(.74,.81,.89),snow);
  m.roughnessNode=mix(m.roughnessNode,.89,snow);
  m.clearcoatNode=m.clearcoatNode.mul(float(1).sub(snow));
  if(m.emissiveNode)m.emissiveNode=m.emissiveNode.mul(float(1).sub(snow));
  return {material:m,setReflectionScale(scale){if(mirror)mirror.reflector.resolutionScale=scale;}};
}
export function physical(color,roughness=.64,surface='sealed'){
  const m=new T.MeshPhysicalNodeMaterial({color,roughness});
  m.userData.rainSurface=surface;
  return m;
}

export function photographedSurface(hex,roughness,kind,maps,tiles,detail){
  const material=physical(hex,roughness,kind);
  const coordinates=uv().mul(vec2(...tiles));
  material.colorNode=texture(maps.color,coordinates).rgb.mul(vec3(material.color.r,material.color.g,material.color.b)).div(.318);
  material.normalNode=normalMap(texture(maps.normal,coordinates),vec2(detail));
  return material;
}
