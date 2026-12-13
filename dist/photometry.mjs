// R_A in cd/(lx·m²), minimum initial specifications from the linked 3M bulletins.
// Rows are observation angles. Columns are entrance angles in one plane.
const materials = {
  white: {observation:[.2,.5,1], entrance:[5,15,40], rows:[[570,360,100],[400,240,50],[120,80,25]], tail:.19},
  red: {observation:[.2,.5,1], entrance:[5,15,40], rows:[[114,110,20],[80,57,10],[24,15,5]], tail:.19},
  yellow: {observation:[.2,.5], entrance:[4,30], rows:[[50,22],[25,13]], tail:.38}
};
// The coastal model maps the bulletin’s signed −5° column to a 5° magnitude.
export const whiteSheeting = materials.white;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const mix = (a, b, t) => a + (b-a)*t;
const ramp = (a, b, value) => {
  const t = clamp((value-a)/(b-a),0,1);
  return t*t*(3-2*t);
};

function sampleAxis(axis, angle) {
  const upper = axis.findIndex(value => angle <= value);
  const lo = upper < 0 ? axis.length-2 : Math.max(0,upper-1);
  return [lo, clamp((angle-axis[lo])/(axis[lo+1]-axis[lo]),0,1)];
}

export function coefficient(material, observation, entrance) {
  const data = materials[material];
  const [row, v] = sampleAxis(data.observation, observation);
  const [column, u] = sampleAxis(data.entrance, entrance);
  const lower = mix(data.rows[row][column], data.rows[row][column+1],u);
  const upper = mix(data.rows[row+1][column], data.rows[row+1][column+1],u);
  const tail = Math.exp(-Math.max(0,observation-data.observation.at(-1))/data.tail);
  return mix(lower,upper,v)*tail*(1-ramp(data.entrance.at(-1),85,entrance));
}

// Idealized lamp profiles. Intensities are approximate candela, with a low-beam
// cutoff above the hotspot and a rise on the passenger side.
export function beamCandela(type, horizontal, vertical) {
  if (type === 'flash') {
    const r = Math.hypot(horizontal,vertical);
    return 14500*Math.exp(-.5*(r/3.4)**2) + 750*(1-ramp(7,21,r));
  }
  if (type === 'high') {
    return 43000*Math.exp(-.5*((horizontal/6.8)**2+(vertical/2.8)**2)) +
      3600*Math.exp(-.5*((horizontal/19)**2+(vertical/7)**2));
  }
  const cutoff = -.62 + .91*ramp(0,5,horizontal);
  const belowCutoff = 1-ramp(cutoff-.20,cutoff+.20,vertical);
  const hotspot = 23500*Math.exp(-.5*(((horizontal-1.4)/7.5)**2+((vertical+2.15)/2.5)**2));
  const spread = 4600*Math.exp(-.5*((horizontal/20)**2+((vertical+4.2)/4.5)**2));
  return (hotspot+spread)*(.018+.982*belowCutoff);
}

export const beamGrid = {width:256,height:192,horizontal:45,vertical:24,max:50000};

export function beamTextureData(type) {
  const {width,height,horizontal,vertical,max} = beamGrid;
  const data = new Uint8Array(width*height*4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const value = beamCandela(type, (x/(width-1)*2-1)*horizontal, (y/(height-1)*2-1)*vertical);
    const index = 4*(y*width+x);
    data[index] = Math.round(Math.sqrt(clamp(value/max,0,1))*255);
    data[index+3] = 255;
  }
  return data;
}

// Match the GPU's linear filtering of the quantized square-root intensity map.
export function sampledBeamLux(data, horizontal, vertical, distance, along, power, channel=0) {
  const {width,height,max} = beamGrid;
  const u = horizontal/(2*beamGrid.horizontal)+.5;
  const v = vertical/(2*beamGrid.vertical)+.5;
  const x = clamp(u*width-.5,0,width-1);
  const y = clamp(v*height-.5,0,height-1);
  const ix = Math.floor(x), iy = Math.floor(y);
  const texel = (col,row) => data[4*(row*width+col)+channel]/255;
  const right = Math.min(ix+1,width-1), top = Math.min(iy+1,height-1);
  const encoded = mix(mix(texel(ix,iy),texel(right,iy),x-ix),
    mix(texel(ix,top),texel(right,top),x-ix),y-iy);
  const chart = 1-ramp(.47,.5,Math.max(Math.abs(u-.5),Math.abs(v-.5)));
  return encoded**2*max*power*chart*ramp(0,.1,along)*(1-ramp(105,135,distance))
    /Math.max(distance**2,.8);
}
