// Relative phase intensity from Krisciunas & Schaefer (1991), eq. 8.
// Kasten & Young (1989) optical air mass, with a tunable zenith extinction.
export function lunarLight(phase,elevation,cloudOpticalDepth,zenithLux=.24){
  const angle=Math.min(180,Math.abs(phase));
  const phaseFlux=10**(-.4*(.026*angle+4e-9*angle**4));
  const transmission=Math.exp(-Math.max(0,cloudOpticalDepth));
  if(elevation<=0)return {phaseFlux,transmission,directLux:0,diffuseLux:0};
  const sine=Math.sin(elevation*Math.PI/180);
  const airMass=1/(sine+.50572*(elevation+6.07995)**-1.6364);
  const clear=zenithLux*phaseFlux*10**(-.4*.18*(airMass-1));
  return {phaseFlux,transmission,directLux:clear*transmission,
    diffuseLux:clear*(1-transmission)*.24*sine};
}
