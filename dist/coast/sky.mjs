import * as T from 'three/webgpu';
import {positionLocal,uniform,normalize,dot,mix,vec3,float,smoothstep,exp,hash,floor,mx_noise_float} from 'three/tsl';

// Analytic single-scattering sky. Integrate optical thickness through a spherical
// glow shell around the lunar disc; distant stars stay fixed to sky directions.
export const cloudAmount=uniform(1),skyFlash=uniform(0);
export const moonPhase=uniform(0),moonAltitude=uniform(0),moonTransmission=uniform(1),moonFlux=uniform(1);
export const cloudOffset=uniform(new T.Vector3());
export function makeSky(direction) {
  const d=normalize(positionLocal),up=d.y.max(0);
  const horizon=exp(up.mul(-6));
  const cosine=dot(d,direction).clamp(-1,1);
  const chord=float(2).mul(float(1).sub(cosine)).max(0).sqrt();
  const shell=float(1).sub(chord.div(.008).pow(2)).max(0).sqrt();
  const mask=float(1).sub(smoothstep(.0078,.008,chord));
  const tangent=vec3(0,1,0).cross(direction).normalize();
  const transverse=dot(d,tangent).div(.008);
  const lit=transverse.mul(moonPhase.sin()).add(shell.mul(moonPhase.cos()));
  const disc=mask.mul(smoothstep(-.04,.04,lit));
  const halo=exp(chord.mul(-35)).mul(.24).add(exp(chord.mul(-170)).mul(.8));
  const cell=d.mul(670);
  const star=hash(dot(floor(cell),vec3(17,61,113))).greaterThan(.996)
    .select(float(1).sub(cell.fract().sub(.5).length().mul(2)).max(0).pow(3),float(0));
  const haze=mx_noise_float(d.mul(7)).mul(.12).add(.93);
  // A low grey cloud deck obscures stars and spreads moonlight into a broad glow.
  const cloud=mx_noise_float(d.mul(4.5).add(cloudOffset)).mul(.23).add(.77).clamp(.42,.96).mul(cloudAmount).min(.99);
  const transmission=float(1).sub(cloud).pow(2);
  const radiance=mix(vec3(.003,.007,.020),vec3(.034,.060,.10),horizon.mul(haze))
    .add(vec3(.021,.025,.030).mul(cloud))
    .add(vec3(.57,.67,.78).mul(halo.mul(moonFlux).add(disc.mul(13)).mul(moonTransmission,moonAltitude).add(exp(chord.mul(-9)).mul(.12,moonFlux,moonAltitude))))
    .add(vec3(.65,.8,1).mul(star,transmission).mul(smoothstep(.02,.25,up)));
  const mat=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false});
  mat.colorNode=radiance.add(vec3(.28,.32,.45).mul(skyFlash));
  const dome=new T.Mesh(new T.SphereGeometry(500,36,18),mat);
  dome.renderOrder=-100;
  return dome;
}
