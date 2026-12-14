import {distanceTier,projectedDistanceScale,sceneryDistances,scenerySector} from './scenery-lod.mjs';
import {railOffsets,railHeight,railDepth,railWidth} from './guardrails.mjs';
import {roadRibbon,roadEdge,shoulderHeight} from './road-profile.mjs';
import {routeStart,dockTurnout,turnoutOffset} from './night-drive.mjs';
import {asphaltHeight} from './road-surface.mjs';
import {lightSurface} from './headlamps.mjs';
import {addRoadLight,followRoadLights,harborFog,fixturePower} from './streetlights.mjs';
import {wetSurface,impactSlope} from './rain.mjs';
import {beadPaint,addSigns,raisedReflector} from './optics.mjs';
import * as T from 'three/webgpu';
import { materialColor,materialRoughness,normalWorld,cameraViewMatrix,uniform, positionWorld, cameraPosition, normalize, dot, float, color, mix, vec3, fog, exp } from 'three/tsl';
import { course, LENGTH } from './course.mjs';
import { wetRoad, physical, photographedSurface } from './materials.mjs';

function ribbon(inner,outer,y,material,cull) {
  const {vertices,indices,steps,strips}=roadRibbon(inner,outer,y,material.userData.rainSurface==='road');
  const g=new T.BufferGeometry();
  const uv=[];
  for(let i=0;i<vertices.length;i+=3)uv.push(vertices[i]/3,-vertices[i+2]/3);
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  function surface(geometry){
    const mesh=new T.Mesh(geometry,material);
    mesh.receiveShadow=true;
    return mesh;
  }
  if(!cull)return surface(g);
  const group=new T.Group();
  const indicesPerStep=strips*6;
  const stepsPerChunk=Math.floor(32*steps/LENGTH);
  const chunkSize=indicesPerStep*stepsPerChunk;
  for(let start=0;start<indices.length;start+=chunkSize){
    const chunk=indices.slice(start,start+chunkSize);
    const first=chunk[0],last=chunk.at(-2);
    const geometry=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(g.attributes)){
      const size=attribute.itemSize;
      geometry.setAttribute(name,new T.BufferAttribute(attribute.array.slice(first*size,(last+1)*size),size));
    }
    geometry.setIndex(chunk.map(index=>index-first));
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius+=2;
    group.add(surface(geometry));
  }
  g.dispose();
  return group;
}
const box=new T.BoxGeometry(1,1,1);
function scatter(scene,g,m,poses,shadows=true){
  const mesh=new T.InstancedMesh(g,m,poses.length),dummy=new T.Object3D();
  poses.forEach(([x,y,z,sx,sy,sz,yaw=0,roll=0],i)=>{
    dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,roll,'YXZ');dummy.scale.set(sx,sy,sz);
    dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
  });
  mesh.castShadow=shadows;mesh.receiveShadow=true;scene.add(mesh);return mesh;
}
function lodScatter(scene,near,middle,far,material,poses,sectorBounds,sectorCulling){
  const groups=new Map();
  for(const pose of poses){
    const key=sectorCulling?scenerySector(pose[0],pose[2]):'all';
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(pose);
  }
  const sectors=[];
  const localBounds=new T.Box3(),part=new T.Box3(),matrix=new T.Matrix4();
  for(const geometry of [...near,middle,far]){
    geometry.computeBoundingBox();
    localBounds.union(geometry.boundingBox);
  }
  for(const [key,items] of groups){
    const first=scatter(scene,near[0],material,items);
    const matrices=first.instanceMatrix.array.slice();
    const batches=[first,...[middle,far].map(geometry=>{
      const batch=new T.InstancedMesh(geometry,material,items.length);
      batch.castShadow=batch.receiveShadow=true;
      scene.add(batch);
      return batch;
    })];
    const bounds=new T.Box3();
    for(let i=0;i<items.length;i++){
      matrix.fromArray(matrices,16*i);
      bounds.union(part.copy(localBounds).applyMatrix4(matrix));
    }
    bounds.expandByScalar(2);
    if(sectorBounds.has(key))sectorBounds.get(key).union(bounds);
    else sectorBounds.set(key,bounds.clone());
    const sphere=bounds.getBoundingSphere(new T.Sphere());
    for(const batch of batches){
      batch.count=0;
      batch.frustumCulled=sectorCulling;
      batch.boundingSphere=sphere;
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    }
    sectors.push({items,matrices,batches,tiers:new Int8Array(items.length).fill(-1)});
  }
  return {
    setDetail(detail){
      for(const {batches} of sectors)batches[0].geometry=near[detail];
    },
    update(view,distances,projection,referenceSize){
      for(const {items,matrices,batches,tiers} of sectors){
        let changed=false;
        for(let i=0;i<items.length;i++){
          const [x,,z,sx,sy,sz]=items[i];
          const scale=sectorCulling?projection*Math.max(.5,Math.max(sx,sy,sz)/referenceSize):1;
          const tier=distanceTier(((x-view.x)**2+(z-view.z)**2)/scale**2,tiers[i],distances);
          changed=changed||tier!==tiers[i];
          tiers[i]=tier;
        }
        if(!changed)continue;
        for(const batch of batches)batch.count=0;
        for(let i=0;i<items.length;i++){
          const batch=batches[tiers[i]],offset=16*i;
          batch.instanceMatrix.array.set(matrices.subarray(offset,offset+16),16*batch.count++);
        }
        for(const batch of batches){
          batch.visible=batch.count>0;
          if(batch.visible)batch.instanceMatrix.needsUpdate=true;
        }
      }
    }
  };
}

function waterGeometry([columns,rows]){
  const geometry=new T.PlaneGeometry(850,950,columns,rows);
  const vertices=geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const u=(vertices.getX(i)+425)/850,v=vertices.getY(i)/475;
    const x=425-850*(1-u)**2.1,y=475*Math.sign(v)*Math.abs(v)**1.45;
    const wave=.19*Math.sin(x*.8+y*.18)+.12*Math.sin(y*.9);
    vertices.setXYZ(i,x,y,wave);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function luminous(hex,intensity){
  const m=physical(hex,.32);m.emissiveNode=color(hex).mul(intensity,fixturePower);return m;
}
// Seven overlapping whorls give each spruce an irregular, drooping outline.
function spruce(branches){
  const vertices=[];
  for(let tier=0;tier<7;tier++){
    const base=.16+tier*.112, radius=.24*(1-tier/8);
    for(let branch=0;branch<branches;branch++){
      const angle=branch*2*Math.PI/branches+tier*2.4;
      const r=radius*(.79+.21*Math.sin(5*branch+tier));
      vertices.push(0,base+.19,0,
        r*Math.cos(angle-.22),base+.04,r*Math.sin(angle-.22),
        r*Math.cos(angle),base-.04,r*Math.sin(angle),
        0,base+.19,0,r*Math.cos(angle),base-.04,r*Math.sin(angle),
        r*Math.cos(angle+.24),base+.045,r*Math.sin(angle+.24));
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();return geometry;
}
function shorelineRock(detail){
  const geometry=new T.IcosahedronGeometry(1,detail);
  const position=geometry.attributes.position;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const radius=1+.15*Math.sin(x*6+z*3)*Math.cos(y*5)+.08*Math.sin(z*9-y*4);
    position.setXYZ(i,x*radius,y*radius,z*radius);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function deckBoard(){
  const geometry=new T.BoxGeometry(1,1,1,3,3,3);
  const position=geometry.attributes.position;
  const point=new T.Vector3(),interior=new T.Vector3();
  for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i);
    interior.copy(point).clampScalar(-.46,.46);
    point.sub(interior).normalize().multiplyScalar(.04).add(interior);
    position.setXYZ(i,point.x,point.y,point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function boulevard(scene,maps,lightweight=false,sectorCulling=true){
  const haze=uniform(.021),roadLights=[],sectorBounds=new Map();
  scene.fogNode=harborFog(haze);
  const {material:asphalt,setReflectionScale}=wetRoad(scene,maps.asphalt,!lightweight);
  function groundMaterial(color){
    const material=physical(color,.64,'mineral');
    material.userData.ground=true;
    return material;
  }
  scene.add(ribbon(-roadEdge,roadEdge,0,asphalt,sectorCulling),ribbon(-8,-roadEdge,shoulderHeight,groundMaterial(0x49474a),false),ribbon(roadEdge,9,shoulderHeight,groundMaterial(0x454344),false));
  const land=new T.Mesh(new T.PlaneGeometry(165,300),groundMaterial(0x272e28));land.rotation.x=-Math.PI/2;land.position.set(46,-.16,0);land.receiveShadow=true;scene.add(land);
  const waterGeometries=sceneryDistances.map(({water})=>waterGeometry(water));
  const sea=new T.Mesh(waterGeometries[0],physical(0x102d38,.17,'water'));
  const waves=impactSlope(positionWorld.xz);
  sea.material.clearcoat=1;
  sea.material.clearcoatRoughness=.12;
  sea.material.clearcoatNormalNode=vec3(waves.x,1,waves.y).normalize().transformDirection(cameraViewMatrix);
  sea.rotation.x=-Math.PI/2;sea.position.set(-461,-.5,0);scene.add(sea);
  const roofing=[],battens=[],balcony=[],rails=[],sills=[],shutters=[],poles=[],arms=[],hoods=[],bulbs=[],trunks=[],crowns=[],dashes=[],edgeLines=[],facades=[],windows=[],cyan=[],rose=[],posts=[];
  function plant(x,z,h,angle){
    trunks.push([x,h*.48,z,h*.025,h*.96,h*.025]);
    crowns.push([x,0,z,h,h,h,angle]);
  }
  // Inland tree line and small groves frame the reverse leg of the loop.
  for(let i=0;i<132;i++){
    const x=76+13*(1+Math.sin(i*71.6)),z=-122+(i%76)*3.3+3*Math.cos(i*22);
    plant(x,z,8+7*(.5+.5*Math.sin(i*17.1)),i*1.73);
  }
  for(let i=0;i<120;i++){
    const p=course(i*LENGTH/120);
    dashes.push([p.x,.009+asphaltHeight(p.x,p.z),p.z,.12,.012,1.55,-p.yaw]);
  }
  for(const offset of [-4.05,4.05]){
    const segments=320;
    for(let i=0;i<segments;i++){
      const p=course((i+.5)*LENGTH/segments,offset);
      const scale=1-offset*p.k;
      edgeLines.push([p.x,.008+asphaltHeight(p.x,p.z),p.z,.105,.009,LENGTH/segments*scale,-p.yaw]);
    }
  }
  for(let i=0;i<20;i++){
    const s=i*LENGTH/20,p=course(s,-6.1),b=course(s,-4.65),tree=course(s+5.3,-7.55);
    const target=course(s,-2.15);
    poles.push([p.x,3.32,p.z,.14,6.64,.14]);
    arms.push([(p.x+b.x)/2,6.64,(p.z+b.z)/2,1.6,.10,.12,-p.yaw]);
    hoods.push([b.x,6.56,b.z,.65,.18,.38,-p.yaw]);
    bulbs.push([b.x,6.452,b.z,.51,.045,.28,-p.yaw]);
    roadLights.push(addRoadLight(scene,b.x,b.z,target.x,target.z));
    if(i%5!==1)plant(tree.x,tree.z,7+2.7*Math.sin(i*3.5),i*2.3);
    const marker=course(s+8,4.94);posts.push([marker.x,.48,marker.z,.12,.9,.14]);
  }
  for(let i=0;i<13;i++){
    const z=-83+i*13,x=i%2?18:22,h=4.7+3*(.5+.5*Math.sin(i*7));
    for(const side of [-1,1]){
      roofing.push([x+side*2.7,h+.92,z,5.95,.19,10.85,0,-side*.34]);
    }
    for(let j=-9;j<=9;j++)battens.push([x-5.035,h/2,z+j*.52,.08,h,.05]);
    facades.push([x,h/2,z,10,h,10]);
    for(let j=-1;j<=1;j++)windows.push([x-5.02,2,z+j*2.5,.07,1.65,1.75]);
    // Balcony slabs and narrow balusters break up the silhouette under raking light.
    balcony.push([x-5.6,h*.59,z,1.24,.16,9.4]);
    rails.push([x-6.14,h*.59+.85,z,.055,.055,9.2]);
    for(let j=-5;j<=5;j++)rails.push([x-6.14,h*.59+.42,z+j*.87,.045,.84,.045]);
    for(let j=-1;j<=1;j++){
      sills.push([x-5.15,1.1,z+j*2.5,.32,.12,2]);
      shutters.push([x-5.09,2,z+j*2.5,.075,1.65,.075]);
    }
    const neon=i%2?cyan:rose;if(i%4===0 || i===5)neon.push([x-5.12,h-.45,z,.12,.16,9.7]);
    if(!lightweight&&i%3===0){const light=new T.PointLight(i%2?0xeeb678:0x88bfbc,110,26,2);light.position.set(x-6,3,z);scene.add(light);}
  }
  scatter(scene,box,beadPaint('yellow'),dashes,false);
  scatter(scene,box,beadPaint('white'),edgeLines,false);scatter(scene,box,physical(0x58636b),poles);
  scatter(scene,box,physical(0x50565a),arms);scatter(scene,box,physical(0x343b40),hoods);
  scatter(scene,box,luminous(0xffddb4,8),bulbs);
  scatter(scene,new T.CylinderGeometry(.65,1,1,9),physical(0x51463b,.64,'timber'),trunks);
  const needles=physical(0x293e34,.83,'foliage');needles.side=T.DoubleSide;
  const treeGeometries=[13,18,24].map(spruce);
  const trees=lodScatter(scene,treeGeometries,spruce(8),spruce(5),needles,crowns,sectorBounds,sectorCulling);
  scatter(scene,box,physical(0x434b4c,.33),roofing);
  scatter(scene,box,physical(0x694e3f,.64,'timber'),battens);
  // A working dock reaches west across the tide line. Piles and stacked
  // basalt break up the shoreline silhouette against the open water.
  const piles=[],planks=[],rocks=[];
  for(let i=0;i<62;i++)planks.push([-24-i*.48,.14,-39,.46,.24,3.2]);
  for(let i=0;i<7;i++)for(const side of [-1,1])piles.push([-24-i*4.6,-.48,-39+side*1.45,.28,2.7,.28]);
  const timber=photographedSurface(0x655642,.64,'timber',maps.timber,[1,3],.37);
  const boardGeometry=deckBoard();
  const deck=scatter(scene,box,timber,planks);
  scatter(scene,new T.CylinderGeometry(.8,1,1,8),physical(0x393731,.64,'timber'),piles);
  for(let i=0;i<64;i++)rocks.push([-36-2*Math.cos(i*2.3),-.45,-113+i*3.55,1.7+.7*Math.sin(i),1.25,2.45,i*1.7]);
  for(const [x,z,h] of [[-78,-95,9],[-120,-124,15],[-106,54,7]])rocks.push([x,-1,z,h*.7,h,h*.9,x]);
  const rockGeometries=[1,2,4].map(shorelineRock);
  const rockMaterial=photographedSurface(0x535454,.68,'mineral',maps.rock,[1,1],.55);
  const shoreline=lodScatter(scene,rockGeometries,rockGeometries[0],shorelineRock(0),rockMaterial,rocks,sectorBounds,sectorCulling);
  scatter(scene,box,physical(0x6c6d71,.64,'mineral'),balcony);scatter(scene,box,physical(0x88877f,.32),rails);
  scatter(scene,box,physical(0x757274),sills);scatter(scene,box,physical(0x29272a),shutters);
  scatter(scene,box,photographedSurface(0x785a47,.64,'timber',maps.timber,[3,2],.36),facades);scatter(scene,box,luminous(0xebae78,.75),windows);
  scatter(scene,box,luminous(0x82c9be,3),cyan);scatter(scene,box,luminous(0xf8aa64,3),rose);scatter(scene,box,physical(0xd3d0ad),posts);
  const roadsideRails=[],railPosts=[],caps=[];
  for(const offset of railOffsets){
    for(let i=0;i<80;i++){
      const p=course(LENGTH*i/80,offset),q=course(LENGTH*(i+1)/80,offset);
      const dx=q.x-p.x,dz=q.z-p.z;
      roadsideRails.push([(p.x+q.x)/2,railHeight,(p.z+q.z)/2,railWidth,railDepth,Math.hypot(dx,dz),Math.atan2(dx,dz)]);
      railPosts.push([p.x,.4,p.z,.22,.8,.22]);
    }
  }
  for(const distance of [126,152,178]){
    const p=course(distance,-7.8);
    caps.push([p.x,.65,p.z,.25,.37,.9,-p.yaw]);
  }
  scatter(scene,box,physical(0x7f8884,.34),caps);
  scatter(scene,box,physical(0x665748,.64,'timber'),roadsideRails);
  scatter(scene,box,physical(0x51483e,.64,'timber'),railPosts);
  const markerBodies=[],markerFaces=[];
  for(const distance of [124,132,140,150,160,170]){
    const p=course(distance,0),face=course(distance-.105,0);
    const ground=asphaltHeight(p.x,p.z);
    markerBodies.push([p.x,ground+.034,p.z,.15,.064,.20,-p.yaw]);
    markerFaces.push([face.x,ground+.047,face.z,.118,.029,.013,-p.yaw]);
  }
  scatter(scene,box,physical(0x353637,.62),markerBodies);
  scatter(scene,box,raisedReflector(),markerFaces);
  const bays=[];
  for(const distance of [routeStart,dockTurnout]){
    for(const end of [distance-5,distance+5]){
      const p=course(end,turnoutOffset);
      bays.push([p.x,.068,p.z,2.2,.01,.11,-p.yaw]);
    }
    for(let s=distance-4.5;s<=distance+4.5;s+=1){
      const p=course(s,turnoutOffset+1.1);
      bays.push([p.x,.068,p.z,.10,.01,.9,-p.yaw]);
    }
  }
  scatter(scene,box,physical(0xb2afa0,.68,'mineral'),bays);
  const dockSign=addSigns(scene);
  // Apply after construction so textured sign faces, instanced props and emissive
  // fixtures keep their own base channels underneath the weather layer.
  const seen=new Set();
  scene.traverse(object=>{
    if(!object.isMesh)return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    for(const m of materials){
      if(!m.isMeshPhysicalNodeMaterial || seen.has(m))continue;
      seen.add(m);
      if(!['water','road'].includes(m.userData.rainSurface))wetSurface(m);
      lightSurface(m,positionWorld,normalWorld,cameraPosition.sub(positionWorld).normalize(),
        m.colorNode||materialColor,m.roughnessNode||materialRoughness);
    }
  });
  let meshDetail=0,nextLOD=0;
  function setMeshDetail(detail){
    meshDetail=detail;nextLOD=0;
    trees.setDetail(detail);shoreline.setDetail(detail);
    deck.geometry=detail===0?box:boardGeometry;
    deck.boundingSphere=null;
    sea.geometry=waterGeometries[detail];
  }
  function updateScenery(view,now,height,fov){
    if(now<nextLOD)return;
    nextLOD=now+200;
    const {tree,rock}=sceneryDistances[meshDetail];
    const projection=projectedDistanceScale(height,fov);
    trees.update(view,tree,projection,10);
    shoreline.update(view,rock,projection,2.3);
  }
  const frustum=new T.Frustum(),cameraMatrix=new T.Matrix4();
  function visibleSectors(camera){
    if(!sectorCulling)return null;
    cameraMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(cameraMatrix,camera.coordinateSystem,camera.reversedDepth);
    let count=0;
    for(const bounds of sectorBounds.values())if(frustum.intersectsBox(bounds))count++;
    return count;
  }
  return {dockSign,setMeshDetail,updateScenery,visibleSectors,setReflectionScale,density:haze,updateStreetlights:followRoadLights(roadLights,scene,lightweight)};
}
