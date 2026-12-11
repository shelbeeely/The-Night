import {atan,float,screenUV,smoothstep,uniform,vec2} from 'three/tsl';

const moisture=uniform(0),cycle=uniform(0),enabled=uniform(0);
export function updateGlass(dt,rain,walking,wipers){
  enabled.value=walking?0:1;
  moisture.value+=(rain-moisture.value)*(-Math.expm1(-dt/(rain>moisture.value?3:9)));
  cycle.value=wipers?(cycle.value+dt*(.42+.58*rain))%1:0;
}
export function resetGlass(rain){moisture.value=rain;cycle.value=0;}
export function windshield(wipers){
  const uv=screenUV;
  const p=uv.sub(vec2(.52,.93)),angle=atan(p.x,p.y.negate());
  const arc=smoothstep(.17,.27,p.length()).mul(float(1).sub(smoothstep(.71,.82,p.length())));
  const phase=angle.add(1.15).div(2.30).clamp(0,1);
  const age=cycle.sub(phase.mul(.47)).fract();
  const swept=float(1).sub(smoothstep(.035,.78,age)).mul(arc,wipers);
  const cells=uv.mul(vec2(94,58));
  const id=cells.floor();
  const random=id.dot(vec2(127.1,311.7)).sin().mul(4375.5453).fract();
  const offset=cells.fract().sub(vec2(random.mul(.4).add(.3),.52)).mul(vec2(1,.76));
  const bead=float(1).sub(smoothstep(.12,.30,offset.length()))
    .mul(smoothstep(.24,.8,random),moisture,enabled,float(1).sub(swept));
  const blade=float(1).sub(smoothstep(.006,.022,angle.sub(float(1).sub(cycle.mul(2).sub(1).abs()).mul(2.30).sub(1.15)).abs()))
    .mul(arc,wipers,enabled);
  return {uv:uv.add(offset.mul(bead,.009)).clamp(.001,.999),bead,blade};
}
