import {course,roadOffset,Driver,LENGTH,wrap} from './course.mjs';
import * as T from './three.mjs';

import {beamCandela, beamGrid, beamTextureData, coefficient} from './photometry.mjs';

const view = document.querySelector('#view');
const error = document.querySelector('#error');
const scene = new T.Scene();
const sky = new T.Color('#101c29');
scene.background = sky;
const camera = new T.PerspectiveCamera(46, 1, .08, 185);
const targets = {
  vest: new T.Vector3(4.1,1.18,22),
  stop: new T.Vector3(4.4, 2.18, -14),
  deer: new T.Vector3(-4.3, 2.04, 6),
  eyes: new T.Vector3(7.35, 1.42, -23)
};
const aim = new T.Vector3().copy(targets.stop);
const beams = Array.from({length:2}, () => ({
  origin:new T.Vector3(), forward:new T.Vector3(), right:new T.Vector3(), up:new T.Vector3()
}));
let redraw=()=>{};
const loader=new T.TextureLoader();
function roadMap(name,color) {
  const map=loader.load('./assets/'+name,()=>redraw());
  map.wrapS=map.wrapT=T.RepeatWrapping;
  if(color) map.colorSpace=T.SRGBColorSpace;
  return map;
}
const asphaltMap=roadMap('asphalt.jpg',true), normalMap=roadMap('asphalt-normal.jpg',false);
const pineMap=loader.load("./assets/pine.png",()=>redraw());
const panorama=loader.load('./assets/night-sky.jpg',t=>{
  t.mapping=T.EquirectangularReflectionMapping;
  t.colorSpace=T.SRGBColorSpace;
  scene.background=t;
  redraw();
});
const driver=new Driver();
let heading=0;
const globals = {
  method:{value:3}, sheen:{value:0}, viewport:{value:new T.Vector2(1,1)},
  pineMap:{value:pineMap},asphaltMap:{value:asphaltMap},roadNormal:{value:normalMap},lampMap:{value:null}, lightCount:{value:2}, origins:{value:beams.map(b=>b.origin)},
  forwards:{value:beams.map(b=>b.forward)}, rights:{value:beams.map(b=>b.right)},
  ups:{value:beams.map(b=>b.up)}, sky:{value:sky}, eye:{value:camera.position}
};
const beamMaps = Object.fromEntries(['flash','low','high'].map(type => {
  const texture = new T.DataTexture(beamTextureData(type),beamGrid.width,beamGrid.height);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return [type,texture];
}));
let sourceType = 'low';
let lightOn = true;
const beamDelta = new T.Vector3();
const sight = new T.Vector3();
const toLamp = new T.Vector3();
const normal = new T.Vector3(0,0,1);
const worldUp = new T.Vector3(0,1,0);
const groundNormal = new T.Vector3(0,1,0);
const deg = T.MathUtils.radToDeg;

function aimedBeam(beam, x,y,z, dx,dy,dz) {
  beam.origin.set(x,y,z);
  beam.forward.set(dx,dy,dz).normalize();
  beam.right.crossVectors(beam.forward,worldUp).normalize();
  beam.up.crossVectors(beam.right,beam.forward);
}

function sampleLamp(beam, point, surfaceNormal) {
  beamDelta.copy(point).sub(beam.origin);
  const distance2 = beamDelta.lengthSq();
  const forward = beamDelta.dot(beam.forward);
  if (forward <= .05) return 0;
  const horizontal = deg(Math.atan2(beamDelta.dot(beam.right),forward));
  const vertical = deg(Math.atan2(beamDelta.dot(beam.up),forward));
  if (Math.abs(horizontal)>beamGrid.horizontal || Math.abs(vertical)>beamGrid.vertical) return 0;
  const incidence = Math.max(0,-beamDelta.dot(surfaceNormal)/Math.sqrt(distance2));
  return beamCandela(sourceType,horizontal,vertical)*incidence/Math.max(.1,distance2);
}

function directLux(point, surfaceNormal) {
  let lux = 0;
  for (let i=0; i<globals.lightCount.value; i++) lux += sampleLamp(beams[i],point,surfaceNormal);
  return lux;
}

const worldVertex = `
  varying vec3 point, surfaceNormal, instanceTint;
  varying vec2 forestUV;
  void main() {
    forestUV=uv;
    vec4 p = vec4(position,1.);
    vec3 n = normal;
    instanceTint = vec3(1.);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      mat3 basis = mat3(instanceMatrix);
      n /= vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      n = basis * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      instanceTint = instanceColor;
    #endif
    point = (modelMatrix * p).xyz;
    mat3 modelBasis = mat3(modelMatrix);
    n /= vec3(dot(modelBasis[0],modelBasis[0]),dot(modelBasis[1],modelBasis[1]),dot(modelBasis[2],modelBasis[2]));
    surfaceNormal = normalize(modelBasis * n);
    gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
  }`;

const tone = `
  vec3 finishColor(vec3 color, float distanceToEye) {
    float haze = 1. - exp(-.000067 * distanceToEye * distanceToEye);
    vec3 mapped = color / (vec3(1.) + color);
    return mix(mapped, sky, haze);
  }`;

function worldMaterial(color, ground = 0) {
  return new T.ShaderMaterial({
    uniforms:{...globals, albedo:{value:new T.Color(color)}, ground:{value:ground}},
    vertexShader:worldVertex,
    fragmentShader:`
      uniform sampler2D lampMap, asphaltMap, roadNormal, pineMap;
      uniform int lightCount;
      uniform vec3 origins[2], forwards[2], rights[2], ups[2], albedo, eye, sky;
      uniform float ground;
      varying vec3 point, surfaceNormal, instanceTint;
  varying vec2 forestUV;
      ${tone}
      float illuminate(int i, vec3 n, out float retro) {
        retro = 0.;
        vec3 delta = point - origins[i];
        float d2 = dot(delta,delta);
        float forward = dot(delta,forwards[i]);
        if (forward < .05 || d2 > 16000.) return 0.;
        vec2 angles = degrees(atan(vec2(dot(delta,rights[i]),dot(delta,ups[i])) / forward));
        vec2 uv = angles / vec2(90.,48.) + .5;
        if (any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) return 0.;
        float value = texture2D(lampMap,uv).r;
        vec3 toLight = -delta*inversesqrt(d2);
        float incidence = max(0.,dot(toLight,n));
        float perpendicularLux = value*value*50000./max(.1,d2);
        if (ground == 3. || ground == 4.) {
          vec3 separation = normalize(eye-point)-toLight;
          float alignment = exp(-dot(separation,separation)/.00077);
          if (ground < 4.) {
            // Glass-bead paint returns light at grazing angles. Scale around
            // standard pavement measurement geometry rather than a sign face.
            float grazing = smoothstep(.001,.018,incidence)*(1.-smoothstep(.045,.26,incidence));
            retro = perpendicularLux * .115 * grazing * alignment;
          } else {
            retro = perpendicularLux * .48 * incidence * alignment;
          }
        }
        return perpendicularLux * incidence;
      }
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx)*.1031);
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 tile = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(tile),hash(tile+vec2(1.,0.)),f.x),
                   mix(hash(tile+vec2(0.,1.)),hash(tile+1.),f.x),f.y);
      }
      void main() {
        vec4 foliage=vec4(1.);
        if(ground==6.){foliage=texture2D(pineMap,forestUV);if(foliage.a<.36)discard;}
        vec3 n = normalize(surfaceNormal);
        if(ground==2.) {
          vec3 micro=texture2D(roadNormal,point.xz*.39).xyz*2.-1.;
          n=normalize(vec3(micro.x*.26,1.,micro.y*.26));
        }
        float lux = 0.;
        float returnA = 0., returnB = 0.;
        if (lightCount > 0) lux += illuminate(0,n,returnA);
        if (lightCount > 1) lux += illuminate(1,n,returnB);
        vec3 material = albedo * instanceTint * (ground==6. ? foliage.rgb*3. : vec3(1.));
        float closeDetail = 1.-smoothstep(3.,36.,length(point-eye));
        float paintCoverage = 1.;
        if (ground > .5 && ground < 4.) {
          float gravel = hash(floor(point.xz*63.));
          float aggregate = mix(.5,gravel,closeDetail);
          float patches = noise(point.xz*.65);
          material *= .60 + .34*patches + .42*aggregate;
          if (ground == 2.) {
            vec3 asphalt=texture2D(asphaltMap,point.xz*.39).rgb;
            material=mix(vec3(.026,.029,.031),asphalt*.55,.88);
          } else if (ground == 3.) {
            float worn = noise(point.xz*6.2);
            paintCoverage = mix(.92,smoothstep(.10,.49,worn+.18*gravel),closeDetail);
            material = mix(vec3(.049,.052,.053),material,paintCoverage);
          }
        }
        if (ground == 5.) {
          float bark = noise(vec2((point.x+point.z)*24.,point.y*.72));
          material *= mix(1.,.56+.66*bark,closeDetail);
        } else if (ground == 6.) {
          float needles = hash(floor(point.xz*35.+point.y*17.));
          float branches = noise((point.xz+point.y*.7)*4.);
          material *= mix(1.,.40+.42*branches+.45*needles,closeDetail);
        }
        vec3 night = material * vec3(.094,.135,.20) * (.50+.50*max(0.,n.y));
        vec3 lit = material * vec3(1.,.92,.81) * lux * .052;
        vec3 returnTint = material/max(.055,max(material.r,max(material.g,material.b)));
        lit += returnTint*(returnA+returnB)*paintCoverage;
        gl_FragColor = vec4(finishColor(night + lit,length(point-eye)),1.);
        #include <colorspace_fragment>
      }`
  });
}

function mesh(geometry, material, x, y, z, parent = scene) {
  const item = new T.Mesh(geometry, material);
  item.position.set(x, y, z);
  parent.add(item);
  return item;
}

const mat = worldMaterial;
const earth = mesh(new T.PlaneGeometry(340,340),mat(0x434a37,1),30,-.035,-10);
earth.rotation.x=-Math.PI/2;
function ribbon(lo,hi,height,material,dashed=false) {
  const verts=[], indices=[];
  const count=240;
  for(let i=0;i<=count;i++) {
    for(const offset of [lo,hi]) {
      const q=course(i*LENGTH/count,offset);
      verts.push(q.x,height,q.z);
    }
    const n=i*2;
    if(i<count && (!dashed || i%4<2)) indices.push(n,n+1,n+2,n+1,n+3,n+2);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  scene.add(new T.Mesh(geometry,material));
}
ribbon(-3.55,3.55,0,mat(0x57585b,2));
ribbon(-.055,.055,.01,mat(0xb6a15f,3),true);
const edgePaint=mat(0xb9bab0,3);
for(const d of [-3.23,3.23]) ribbon(d-.052,d+.052,.012,edgePaint);
const delineators=[];
const posts=new T.InstancedMesh(new T.BoxGeometry(.085,1.06,.054),mat(0x5b605d),64);
const reflectors=new T.InstancedMesh(new T.PlaneGeometry(.066,.128),mat(0xeee2bd,4),64);
const mount=new T.Object3D();
for(let i=0;i<32;i++) for(const offset of [-3.92,3.92]) {
  const q=course((i+.45)*LENGTH/32,offset), index=delineators.length;
  delineators.push([q.x,q.z]);
  mount.rotation.y=-q.yaw;
  mount.position.set(q.x,.53,q.z);mount.updateMatrix();posts.setMatrixAt(index,mount.matrix);
  mount.position.set(q.x-.032*Math.sin(q.yaw),.94,q.z+.032*Math.cos(q.yaw));
  mount.updateMatrix();reflectors.setMatrixAt(index,mount.matrix);
}
scene.add(posts,reflectors);

let seed = 217;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const trees = [];
const treeCount = 350;
const trunks = new T.InstancedMesh(new T.CylinderGeometry(.10, .22, 1, 6), mat(0x63574a,5), treeCount);
const foliageMaterial=mat(0x698473,6);
foliageMaterial.side=T.DoubleSide;
const leaves=new T.InstancedMesh(new T.PlaneGeometry(1,1),foliageMaterial,treeCount*2);
const dummy = new T.Object3D();
for (let i = 0; i < treeCount; i++) {
  const side = i % 2 ? 1 : -1;
  const treePos=course(random()*LENGTH,side*(7+random()*21));
  const {x,z}=treePos;
  const h = 3 + random() * 9;
  if (side > 0 && z > -28 && z < 16 && x < 10.5) dummy.position.set(x + 3, h / 2, z);
  else dummy.position.set(x, h / 2, z);
  const treeX = dummy.position.x;
  const radius = .13 + .009*h;
  trees.push([treeX,z,h,radius]);
  dummy.scale.setScalar(1);
  dummy.scale.y = h;
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);
  for(let j=0;j<2;j++){
    dummy.position.set(treeX,h*.5,z);
    dummy.rotation.y=i*1.3+j*Math.PI/2;
    dummy.scale.set(h*.58,h,1);
    dummy.updateMatrix();
    leaves.setMatrixAt(i*2+j,dummy.matrix);
    leaves.setColorAt(i*2+j,new T.Color().setScalar(.62+random()*.32));
  }
}
scene.add(trunks, leaves);
trees.sort((a,b)=>a[1]-b[1]);

function retro(texture, type, color = 0xffffff) {
  return new T.ShaderMaterial({
    uniforms:{
      ...globals, image:{value:texture}, tint:{value:new T.Color(color)},
      type:{value:type}, irradiance:{value:new T.Vector2()}, faceLight:{value:new T.Vector3()}
    },
    vertexShader:`
      varying vec3 point;
      varying vec2 texCoord;
      varying vec3 surfaceN;
      void main() {
        surfaceN=normalize(mat3(modelMatrix)*normal);
        texCoord = uv;
        point = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      uniform sampler2D image;
      uniform vec3 tint, faceLight, eye, sky;
      uniform int type, method;
      uniform float sheen;
      uniform vec2 viewport, irradiance;
      uniform vec3 origins[2];
      varying vec3 point;
      varying vec2 texCoord;
      varying vec3 surfaceN;
      ${tone}
      float lobe(vec3 N, vec3 V, vec3 L, float alpha) {
        float nv=dot(N,V), nl=dot(N,L);
        if(min(nv,nl)<=0.) return 0.;
        vec3 axis=reflect(-V,N);
        if(method==2) {
          float weight=.98*(1.-pow(1.-nv,3.));
          N=normalize(mix(N,V,weight));
          axis=V;
          nv=max(.001,dot(N,V));
          nl=max(.001,dot(N,L));
        }
        vec3 sum=axis+L;
        vec3 H=sum*inversesqrt(max(dot(sum,sum),1e-8));
        float nh=clamp(dot(N,H),0.,1.);
        float a2=alpha*alpha;
        float d=(1.-nh)*(1.+nh)+nh*nh*a2;
        float D=a2/(3.141593*d*d);
        float F=.04+.96*pow(1.-clamp(dot(axis,H),0.,1.),5.);
        float gv=nv+sqrt(a2+(1.-a2)*nv*nv);
        float gl=nl+sqrt(a2+(1.-a2)*nl*nl);
        return D*F/(gv*gl);
      }
      void main() {
        vec3 color;
        if (type == 2) {
          color = tint * (.003 + faceLight.x * .12);
        } else {
          vec4 face = texture2D(image,texCoord);
          if (face.a < .45) discard;
          if (type >= 3) {
            float tapeMask = smoothstep(.12,.27,face.b);
            color = face.rgb*(.060+faceLight.z*.044) + vec3(.95,.98,1.)*faceLight.x*.0027*tapeMask;
          } else {
          vec3 pigment = face.rgb / max(.14,max(face.r,max(face.g,face.b)));
          float whiteInk = smoothstep(.07,.6,face.g);
          float yellowInk = smoothstep(.02,.40,face.r);
          float retroLight = type == 0 ? mix(faceLight.x,faceLight.y,whiteInk) : faceLight.x*yellowInk;
          color = pigment * (.034*max(face.r,.03) + retroLight*.0027) + face.rgb*faceLight.z*.006;
          }
        }
        if(method!=0) {
          vec4 base=vec4(tint,1.);
          if(type!=2) base=texture2D(image,texCoord);
          float mask=type==4 ? 0. : (type==3 ? smoothstep(.12,.27,base.b) : smoothstep(.008,.16,base.r));
          vec3 N=normalize(surfaceN), V=normalize(eye-point);
          float nv=clamp(dot(N,V),0.,1.);
          float alpha=type==0 ? .023 : (type==1 ? .045 : .032);
          float returned=1.-pow(1.-nv,3.);
          if(method!=1) {
            returned=0.;
            for(int i=0;i<2;i++) {
              vec3 L=normalize(origins[i]-point);
              returned+=irradiance[i]*lobe(N,V,L,alpha)*.085;
            }
          }
          vec3 tintReturn=base.rgb/max(.08,max(base.r,max(base.g,base.b)));
          if(type!=2 && sheen>.0) {
            vec2 screen=gl_FragCoord.xy/viewport;
            float grazing=pow(1.-nv,3.);
            float noise=fract(sin(dot(floor(texCoord*87.),vec2(12.9898,78.233)))*43758.5453);
            vec3 bands=.5+.5*cos(6.283185*(screen.x*1.4+screen.y*.35+1.8*grazing+.08*noise+vec3(0.,.333,.667)));
            tintReturn*=mix(vec3(1.),.65+.70*bands,.42*smoothstep(.12,.70,grazing));
          }
          color=base.rgb*(.035+.028*(irradiance.x+irradiance.y))+tintReturn*returned*mask;
        }
        gl_FragColor = vec4(finishColor(color,length(point-eye)),1.);
        #include <colorspace_fragment>
      }`
  });
}

function signTexture(stop) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  c.translate(256, 256);
  const sides = stop ? 8 : 4;
  const radius = stop ? 254 : 251;
  c.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = i * Math.PI * 2 / sides + (stop ? Math.PI / 8 : 0);
    c.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  c.closePath();
  c.fillStyle = stop ? '#bc291f' : '#e9ad2b';
  c.fill();
  c.save();
  c.scale(.92, .92);
  c.strokeStyle = stop ? '#fff7e8' : '#10100c';
  c.lineWidth = stop ? 11 : 6;
  c.stroke();
  c.restore();
  if (stop) {
    c.font = 'bold 132px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff7e8';
    c.fillText('STOP', 0, 4, 398);
  } else {
    c.fillStyle = '#11100b';
    c.beginPath();
    c.ellipse(-10, 4, 99, 34, -.14, 0, 2 * Math.PI);
    c.fill();
    c.beginPath();
    c.ellipse(79, -26, 27, 13, -.93, 0, 2 * Math.PI);
    c.ellipse(104, -48, 25, 10, .36, 0, 2 * Math.PI);
    c.fill();
    c.strokeStyle = '#11100b';
    c.lineWidth = 10;
    c.lineCap = 'round';
    for (const [a,b,d,e,f,g] of [[-75,18,-100,51,-62,78],[-68,15,-46,47,-62,63],[55,10,99,39,111,62],[39,15,68,44,56,73],[-93,1,-110,-13,-124,-17],[96,-51,82,-74,68,-80],[89,-67,92,-83,90,-88],[106,-52,110,-69,103,-82]]) {
      c.beginPath(); c.moveTo(a,b); c.lineTo(d,e); c.lineTo(f,g); c.stroke();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
const signs = {};
for (const [key,size,angle,faceType] of [['stop',.91,-.08,0],['deer',.96,.12,1]]) {
  const p = targets[key];
  const texture = signTexture(key === 'stop');
  const material = retro(texture,faceType);
  const plate = mesh(new T.PlaneGeometry(size,size),material,p.x,p.y,p.z);
  plate.rotation.y = angle;
  signs[key] = {size,image:texture.image,irradiance:material.uniforms.irradiance.value,faceLight:material.uniforms.faceLight.value,normal:new T.Vector3(Math.sin(angle),0,Math.cos(angle))};
  mesh(new T.BoxGeometry(.068,p.y,.057),mat(0x7d8884),p.x,p.y/2,p.z-.039);
}

const deer = new T.Group();
deer.position.set(7.35,0,-23);
scene.add(deer);
const fur = mat(0x5b4331);
const darkFur = mat(0x403125);
const sphere = new T.SphereGeometry(1, 14, 10);
function ellipsoid(x,y,z,sx,sy,sz, color = fur) {
  const item = mesh(sphere,color,x,y,z,deer);
  item.scale.set(sx,sy,sz);
  return item;
}
ellipsoid(.42,.88,-.22,.79,.30,.28).rotation.y = .25;
ellipsoid(.05,1.11,-.01,.21,.39,.20).rotation.z = -.32;
ellipsoid(0,1.41,.07,.23,.21,.17);
ellipsoid(0,1.31,.18,.13,.10,.13,darkFur);
ellipsoid(-.24,1.58,.02,.075,.17,.045).rotation.z = .73;
ellipsoid(.23,1.58,.02,.075,.17,.045).rotation.z = -.73;
for (const x of [-.13,.87]) for (const z of [-.36,.01]) {
  mesh(new T.CylinderGeometry(.065,.037,.72,8),fur,x,.39,z,deer);
}
const eyes = [];
for (const x of [-.137,.137]) {
  const material = retro(null,2,0xc6db95);
  const eyeMesh = mesh(new T.CircleGeometry(.024,14),material,x,1.45,.215,deer);
  eyes.push({mesh:eyeMesh,irradiance:material.uniforms.irradiance.value,faceLight:material.uniforms.faceLight.value,point:new T.Vector3()});
}

// A center-sampled direct-light visibility ray is shared by the retro surfaces.
const visibilityRay = new T.Ray();
const rayHit = new T.Vector3();
const postBounds = delineators.map(([x,z])=>new T.Box3(
  new T.Vector3(x-.043,0,z-.027),new T.Vector3(x+.043,1.06,z+.027)));

function garmentImage(tapeOnly) {
  const image = document.createElement('canvas');
  image.width=192;
  image.height=192;
  const ctx=image.getContext('2d');
  ctx.beginPath();
  const outline=[[50,12],[75,8],[96,61],[117,8],[142,12],[144,52],[165,73],[158,178],[34,178],[27,73],[48,52]];
  outline.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
  ctx.clip();
  if (!tapeOnly) {
    ctx.fillStyle='#d78520';
    ctx.fillRect(0,0,192,192);
    ctx.fillStyle='#44392e';
    ctx.fillRect(94,42,4,140);
  }
  ctx.fillStyle='#acb2aa';
  for(const y of [114,139]) ctx.fillRect(0,y,192,12);
  for(const x of [57,125]) ctx.fillRect(x,0,11,114);
  return image;
}
const vestImage=garmentImage(false);
const tapeImage=garmentImage(true);
// Shared low-poly worker components, scaled in meters.
const crewGeometry = new T.SphereGeometry(1,12,8);
const uniformCloth=mat(0x394853), workBoot=mat(0x372e25), skin=mat(0xba866a), helmet=mat(0xd5b563);
function workerBody(x) {
  function part(material,dx,y,z,sx,sy,sz,roll=0) {
    const obj=mesh(crewGeometry,material,x+dx,y,22+z);
    obj.scale.set(sx,sy,sz);
    obj.rotation.z=roll;
  }
  part(uniformCloth,0,1.18,-.105,.228,.345,.14);
  part(skin,0,1.60,-.094,.106,.143,.10);
  part(helmet,0,1.70,-.10,.118,.086,.115);
  part(helmet,0,1.665,-.067,.15,.018,.147);
  for(const side of [-1,1]) {
    part(uniformCloth,side*.117,.51,-.10,.097,.47,.108,side*.034);
    part(workBoot,side*.13,.079,-.045,.103,.083,.15);
    part(uniformCloth,side*.245,1.22,-.095,.075,.22,.082,side*.103);
    part(skin,side*.267,.980,-.066,.055,.097,.057);
  }
}
for (const [key,x] of [['vest',targets.vest.x],['fabric',targets.vest.x+1.]]) {
  targets[key]=new T.Vector3(x,1.18,22);
  const texture=new T.CanvasTexture(vestImage);
  texture.colorSpace=T.SRGBColorSpace;
  const material=retro(texture,key==='vest' ? 3 : 4);
  workerBody(x);
  const front=new T.PlaneGeometry(.74,.74,12,1);
  const vertices=front.attributes.position;
  for(let i=0;i<vertices.count;i++) {
    const u=vertices.getX(i)/.37;
    vertices.setZ(i,.046-.16*u*u);
  }
  front.computeVertexNormals();
  mesh(front,material,x,1.18,22);
  signs[key]={size:.74,image:vestImage,tape:key==='vest',garment:true,
    normal:new T.Vector3(0,0,1),irradiance:material.uniforms.irradiance.value,faceLight:material.uniforms.faceLight.value};
}

function clearSight(origin, point) {
  const direction=visibilityRay.direction.subVectors(point,origin);
  const distance=direction.length();
  visibilityRay.origin.copy(origin);
  direction.normalize();
  for(const bounds of postBounds) {
    if(visibilityRay.intersectBox(bounds,rayHit) && origin.distanceTo(rayHit)<distance-.003) return false;
  }
  const dx = point.x-origin.x;
  const dz = point.z-origin.z;
  const length2 = dx*dx+dz*dz;
  if (length2 < .1) return true;
  for (const [x,z,h,radius] of trees) {
    if (z >= Math.max(point.z,origin.z) || z <= Math.min(point.z,origin.z)) continue;
    const t = ((x-origin.x)*dx+(z-origin.z)*dz)/length2;
    if (t <= 0 || t >= 1 || T.MathUtils.lerp(origin.y,point.y,t)>h) continue;
    if ((origin.x+t*dx-x)**2+(origin.z+t*dz-z)**2 < radius*radius) return false;
  }
  return true;
}

function updateSignLight(key) {
  const p = targets[key];
  const sign = signs[key];
  const isStop = key === 'stop';
  sight.copy(camera.position).sub(p);
  sign.faceLight.set(0,0,0);
  sign.irradiance.set(0,0);
  for (let i=0; i<globals.lightCount.value; i++) {
    const origin = beams[i].origin;
    const lux = sampleLamp(beams[i],p,sign.normal);
    if (!lux || !clearSight(origin,p)) continue;
    sign.irradiance.setComponent(i,lux);
    toLamp.copy(origin).sub(p);
    const observation = deg(toLamp.angleTo(sight));
    const entrance = deg(toLamp.angleTo(sign.normal));
    if(sign.garment) {
      // 8910 typical 500 cd/(lx m²) at 0.2° observation and -4° entrance.
      // Angular width outside that reference point is illustrative.
      if(sign.tape) sign.faceLight.x += lux*500*Math.exp(-.5*(observation**2-.2**2)/.9**2)
        *Math.max(0,Math.cos(T.MathUtils.degToRad(entrance)))/Math.cos(T.MathUtils.degToRad(4));
      sign.faceLight.z+=lux;
      continue;
    }
    sign.faceLight.x += lux*coefficient(isStop ? 'red' : 'yellow',observation,entrance);
    if (isStop) sign.faceLight.y += lux*coefficient('white',observation,entrance);
    sign.faceLight.z += lux;
  }
}

function updateEyeLight() {
  deer.updateMatrixWorld(true);
  normal.set(Math.sin(deer.rotation.y),0,Math.cos(deer.rotation.y));
  for (const eye of eyes) {
    eye.mesh.getWorldPosition(eye.point);
    sight.copy(camera.position).sub(eye.point);
    eye.faceLight.x = 0;
    eye.irradiance.set(0,0);
    if (sight.angleTo(normal) > .61) continue;
    for (let i=0; i<globals.lightCount.value; i++) {
      const origin = beams[i].origin;
      const lux = sampleLamp(beams[i],eye.point,normal);
      if (!lux || !clearSight(origin,eye.point)) continue;
      eye.irradiance.setComponent(i,lux);
      const separation = deg(toLamp.copy(origin).sub(eye.point).angleTo(sight));
      eye.faceLight.x += lux * Math.exp(-.5*(separation/1.32)**2);
    }
  }
}

const previewV=new T.Vector3(), previewL=new T.Vector3(), previewN=new T.Vector3(), previewH=new T.Vector3();
try {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const surface=document.createElement('canvas');
  const context=surface.getContext('webgl2',{antialias:!coarse,alpha:false});
  if(!context) throw new Error('WebGL 2 unavailable');
  const renderer=new T.WebGLRenderer({canvas:surface,context});
  const isWebGL=true;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label','Night road. Use W and S to move, A and D to change lane position, F for lights, B to toggle high beams, and E to switch between driving and walking.');
  view.prepend(canvas);
  const source = document.querySelector('#source');
  const quality = document.querySelector('#quality');
  const lamp = document.querySelector('#lamp');
  const offset = document.querySelector('#offset');
  const fpsDisplay = document.querySelector('#performance');
  const distanceLabel = document.querySelector('#distance');
  const angleLabel = document.querySelector('#angle');
  const luxLabel = document.querySelector('#lux');
  const buttons = [...document.querySelectorAll('[data-target]')];
  const movementButtons = [...document.querySelectorAll('[data-move]')];
  const activeKeys = new Set();
  const keyActions = new Map([
    ['w','forward'],['arrowup','forward'],['s','reverse'],['arrowdown','reverse'],
    ['a','left'],['arrowleft','left'],['d','right'],['arrowright','right']
  ]);

  const pointer = new T.Vector2();
  const ray = new T.Raycaster();
  const look = new T.Vector3();
  const mode = document.querySelector('#mode');
  let lastCarSource = 'low';
  let walking = false;
  let selection = 'stop';
  let positionX = 1.56;
  let positionZ = 58;
  let speed = 0;
  let frame = 0;
  let previousTime = 0;
  let lastFrameRender = 0;
  let sampleTime = 0;
  let sampleFrames = 0;
  let adaptiveScale = 1;

  function render() {
    const q=course(driver.s,driver.offset);
    positionX=q.x;positionZ=q.z;heading=q.yaw+driver.angle;
    const sin=Math.sin(heading),cos=Math.cos(heading);
    const bob = walking && speed ? Math.sin(positionZ*6.2)*.025 : 0;
    camera.position.set(positionX, walking ? 1.66+bob : 1.38,positionZ);
    camera.lookAt(look.set(positionX+30*sin,camera.position.y+.25,positionZ-30*cos));
    camera.updateMatrixWorld();
    const p = targets[selection];
    if (sourceType === 'flash') {
      if (p) aim.copy(p);
      const x=positionX+Number(offset.value)*cos;
      const z=positionZ+Number(offset.value)*sin;
      const y = camera.position.y-.05;
      aimedBeam(beams[0],x,y,z,aim.x-x,aim.y-y,aim.z-z);
    } else {
      // Light mounts are rigidly attached to the car. Both use the same forward axis.
      for(let i=0;i<2;i++){
        const side=i ? .71 : -.71;
        aimedBeam(beams[i],positionX+side*cos+1.72*sin,.64,positionZ+side*sin-1.72*cos,sin,0,-cos);
      }
    }
    globals.lampMap.value = beamMaps[sourceType];
    globals.lightCount.value = lightOn ? (sourceType === 'flash' ? 1 : 2) : 0;
    deer.rotation.y = T.MathUtils.clamp(Math.atan2(positionX-deer.position.x,positionZ-deer.position.z)*.68,-.7,.7);
    updateSignLight('stop');
    updateSignLight('deer');
    updateSignLight('vest');
    updateSignLight('fabric');
    updateEyeLight();
    if (p) {
      const fromTarget = sight.copy(camera.position).sub(p);
      const count = sourceType === 'flash' ? 1 : 2;
      const angles = [];
      for (let i=0;i<count;i++) angles.push(deg(fromTarget.angleTo(toLamp.copy(beams[i].origin).sub(p))).toFixed(2)+'°');
      distanceLabel.value = fromTarget.length().toFixed(1)+' m';
      angleLabel.value = angles.join(' / ');
      const surfaceLux = selection === 'eyes' ? null : signs[selection].faceLight.z;
      luxLabel.value = surfaceLux === null ? '—' : surfaceLux.toFixed(1)+' lx';
    } else {
      distanceLabel.value = angleLabel.value = luxLabel.value = '—';
    }
    document.querySelector('#speed').textContent=walking ? 'ON FOOT' : Math.round(Math.abs(speed)*3.6)+' km/h';
    document.querySelector('#lap').textContent='Lap '+(driver.laps+1)+' · '+Math.round(wrap(driver.s))+' m';
    renderer.render(scene,camera);
  }

  function resize() {
    const {clientWidth:w,clientHeight:h} = view;
    if (!w || !h) return;
    camera.aspect = w/h;
    camera.fov = Math.max(43, deg(2*Math.atan(.43/camera.aspect)));
    camera.updateProjectionMatrix();
    const settings = quality.value === 'detail' ? {pixels:920000,dpr:1.65} :
      quality.value === 'battery' ? {pixels:330000,dpr:1} : {pixels:540000,dpr:1.25};
    if (isWebGL) renderer.setPixelRatio(Math.min(devicePixelRatio,settings.dpr,Math.sqrt(settings.pixels/(w*h)))*adaptiveScale);
    renderer.setSize(w,h,false);
    globals.viewport.value.set(canvas.width,canvas.height);
    render();
  }

  function advance(now) {
    frame = 0;
    const dt = previousTime ? Math.min(.15,(now-previousTime)/1000) : 1/60;
    previousTime = now;
    const forward = Number(activeKeys.has('forward')) - Number(activeKeys.has('reverse'));
    const steer = Number(activeKeys.has('right')) - Number(activeKeys.has('left'));
    const steps=Math.ceil(dt/(1/90));
    for(let i=0;i<steps;i++) driver.step(dt/steps,forward>0,forward<0,steer,walking);
    speed=driver.speed;
    const interval = 1000/(quality.value==='detail' && isWebGL ? 60 : 30);
    const elapsed = now-lastFrameRender;
    if (!lastFrameRender || elapsed >= interval-1.5) {
      lastFrameRender = !lastFrameRender || elapsed > interval*2 ? now : now-(elapsed-interval);
      render();
      sampleFrames++;
    }
    if (!sampleTime) sampleTime = now;
    if (now-sampleTime>1600) {
      const fps = sampleFrames*1000/(now-sampleTime);
      fpsDisplay.value = Math.round(fps)+' fps while moving';
      if (isWebGL && quality.value === 'auto' && fps < 25 && adaptiveScale > .69) {
        adaptiveScale = Math.max(.68,adaptiveScale*.86);
        resize();
      }
      sampleTime = now;
      sampleFrames = 0;
    }
    if (speed || activeKeys.size) frame=requestAnimationFrame(advance);
    else {
      previousTime = sampleTime = sampleFrames = lastFrameRender = 0;
      fpsDisplay.value = 'Paused at rest';
      render();
    }
  }
  function startMotion() {
    if (!frame) frame=requestAnimationFrame(advance);
  }
  function reset() {
    activeKeys.clear();
    driver.reset();
    positionX=1.56;
    positionZ=58;
    speed=0;
    chooseTarget('stop');
  }
  function setLampUI() {
    lamp.setAttribute('aria-pressed',String(lightOn));
    lamp.textContent = lightOn ? 'Lights on' : 'Lights off';
    document.querySelector('#lampStatus').textContent = lightOn ?
      ({low:'LOW BEAMS',high:'HIGH BEAMS',flash:'FLASHLIGHT'})[sourceType] : 'LIGHTS OFF';
  }
  function toggle() {
    lightOn=!lightOn;
    setLampUI();
    render();
  }
  function updateSource() {
    sourceType = source.value;
    if (sourceType !== 'flash') lastCarSource=sourceType;
    document.querySelector('#flashlightControls').hidden = sourceType !== 'flash';
    setLampUI();
    render();
  }
  function updateMode() {
    walking = mode.value === 'walk';
    activeKeys.clear();
    speed = 0;
    const title = walking ? 'Walk backward' : 'Brake / reverse';
    document.querySelector('[data-move="reverse"]').textContent = title;
    document.querySelector('[data-move="forward"]').textContent = walking ? 'Walk forward' : 'Accelerate';
    if (!walking) positionX=T.MathUtils.clamp(positionX,-2.65,2.65);
    source.value = walking ? 'flash' : lastCarSource;
    source.disabled = walking;
    updateSource();
  }
  function chooseTarget(key) {
    selection = key;
    if (key) aim.copy(targets[key]);
    buttons.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.target===key)));
    render();
  }
  function pointAt(event) {
    if (sourceType !== 'flash') return;
    const bounds = canvas.getBoundingClientRect();
    pointer.set(2*(event.clientX-bounds.left)/bounds.width-1,1-2*(event.clientY-bounds.top)/bounds.height);
    ray.setFromCamera(pointer,camera);
    let range=32,closest=.11;
    for(const p of Object.values(targets)){
      const screen=p.clone().project(camera);
      if(Math.abs(screen.z)>1) continue;
      const dist=Math.hypot((screen.x-pointer.x)*camera.aspect,screen.y-pointer.y);
      if(dist<closest){closest=dist;range=camera.position.distanceTo(p);}
    }
    ray.ray.at(range,aim);
    chooseTarget(null);
  }
  canvas.addEventListener('pointerdown',event=>{
    if(sourceType!=='flash') return;
    canvas.setPointerCapture(event.pointerId);
    pointAt(event);
  });
  canvas.addEventListener('pointermove',event=>{
    if(event.pointerType==='mouse' || canvas.hasPointerCapture(event.pointerId)) pointAt(event);
  });
  document.addEventListener('keydown',event=>{
    if (event.target.closest('input,select,button,a') || event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const action = keyActions.get(key);
    if (action) {
      event.preventDefault();
      activeKeys.add(action);
      startMotion();
    } else if (!event.repeat && key === 'f') toggle();
    else if (!event.repeat && key === 'b') {
      if(!walking) {source.selectedIndex=1-source.selectedIndex;updateSource();}
    } else if (!event.repeat && key === 'e') {mode.value=walking ? 'drive' : 'walk';updateMode();}
    else if (!event.repeat && key === 'r') reset();
  });
  document.addEventListener('keyup',event=>{
    activeKeys.delete(keyActions.get(event.key.toLowerCase()));
  });
  function release() {
    activeKeys.clear();
    driver.speed=speed=0;
  }
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) release(); });
  for (const button of movementButtons) {
    const action = button.dataset.move;
    const stop = () => activeKeys.delete(action);
    button.addEventListener('pointerdown',event=>{
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      activeKeys.add(action);
      startMotion();
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(event,stop);
    button.addEventListener('click',event=>{
      if (event.detail) return;
      driver.step(.12,action==='forward',action==='reverse',Number(action==='right')-Number(action==='left'),walking);
      speed=driver.speed;
      startMotion();
      render();
    });
  }
  for (const button of buttons) button.addEventListener('click',()=>chooseTarget(button.dataset.target));
  document.querySelector('#reset').addEventListener('click',reset);
  offset.addEventListener('input',()=>{
    document.querySelector('#meters').value=Number(offset.value).toFixed(2)+' m';
    render();
  });
  source.addEventListener('change',updateSource);
  mode.addEventListener('change',updateMode);
  const method=document.querySelector('#materialMethod');
  const sheen=document.querySelector('#rainbow');
  const explanation=document.querySelector('#materialNote');
  function updateMaterial() {
    globals.method.value=Number(method.value);
    globals.sheen.value=Number(sheen.checked);
    sheen.disabled=!isWebGL || globals.method.value===0;
    const notes=['Published sign coefficients and estimated garment and eye returns.',
      'Masked emission follows the camera even with both lights off.',
      'The normal leans toward the observer. Highlights can shift at oblique angles.',
      'Each lamp produces a GGX return centered toward its own position.'];
    explanation.textContent=notes[globals.method.value]+(isWebGL ? '' : ' Canvas preview uses center-sampled shading.');
    render();
  }
  method.addEventListener('change',updateMaterial);
  sheen.addEventListener('change',updateMaterial);
  lamp.addEventListener('click',toggle);
  quality.addEventListener('change',()=>{adaptiveScale=1;resize();});
  redraw=render;
  new ResizeObserver(resize).observe(view);
  setLampUI();
  resize();
  updateMaterial();
} catch (failure) {
  error.textContent='The optics circuit requires WebGL 2. Rendering is unavailable in this browser.';
  error.hidden=false;
  document.querySelectorAll('.lab button,.lab input,.lab select').forEach(el=>el.disabled=true);
  console.error(failure);
}


