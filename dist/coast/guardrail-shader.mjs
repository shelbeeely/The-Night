import {Fn,If,float,mix,vec2} from 'three/tsl';
import {NORTH,RADIUS,SOUTH} from './course.mjs';
import {railBottom,railHalfWidth,railRadii,railTop} from './guardrails.mjs';

function nonzero(value){
  return mix(value.min(-.000001),value.max(.000001),value.step(0));
}

function radiusSquared(point){
  const x=point.x.sub(RADIUS),z=point.y.sub(point.y.clamp(NORTH,SOUTH));
  return x.mul(x).add(z.mul(z));
}

export const guardrailVisibility=Fn(([origin,ray])=>{
  const visible=float(1).toVar();
  const y=nonzero(ray.y);
  const a=float(railBottom).sub(origin.y).div(y),b=float(railTop).sub(origin.y).div(y);
  const first=a.min(b).max(.001),last=a.max(b).min(.995);
  If(first.lessThan(last),()=>{
    const p=origin.xz.add(ray.xz.mul(first)),v=ray.xz.mul(last.sub(first));
    const length=v.dot(v).max(.000001);
    const distance=t=>radiusSquared(p.add(v.mul(t.clamp(0,1))));
    const nearEnd=end=>distance(vec2(RADIUS,end).sub(p).dot(v).div(length));
    const start=radiusSquared(p),end=radiusSquared(p.add(v));
    // Distance to the straight spine is convex along a ray. Its maximum
    // is at an endpoint; its minimum can also be at a spine crossing.
    const axis=distance(float(RADIUS).sub(p.x).div(nonzero(v.x)));
    const min=start.min(end).min(axis).min(nearEnd(NORTH)).min(nearEnd(SOUTH));
    const max=start.max(end);
    const band=radius=>min.lessThanEqual((radius+railHalfWidth)**2)
      .and(max.greaterThanEqual((radius-railHalfWidth)**2));
    // Avoid self-shadowing the timber face being illuminated.
    const target=origin.add(ray),r=radiusSquared(target.xz);
    const onBand=radius=>r.greaterThanEqual((radius-railHalfWidth-.04)**2)
      .and(r.lessThanEqual((radius+railHalfWidth+.04)**2));
    const onRail=target.y.greaterThanEqual(railBottom-.02).and(target.y.lessThanEqual(railTop+.02))
      .and(onBand(railRadii[0]).or(onBand(railRadii[1])));
    visible.assign(band(railRadii[0]).or(band(railRadii[1])).and(onRail.not()).select(0,1));
  });
  return visible;
});
