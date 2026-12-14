export const sceneryDistances=[
  {tree:[30,70],rock:[42,85],water:[46,36]},
  {tree:[45,100],rock:[60,120],water:[68,50]},
  {tree:[55,125],rock:[72,145],water:[90,64]}
];

export function distanceTier(distanceSquared,previous,[near,far]){
  const transition=6;
  const nearEdge=near+(previous===0?transition:previous<0?0:-transition);
  const farEdge=far+(previous===2?-transition:previous<0?0:transition);
  if(distanceSquared<=nearEdge**2)return 0;
  if(distanceSquared<=farEdge**2)return 1;
  return 2;
}
