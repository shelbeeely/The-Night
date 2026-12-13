import * as T from 'three/webgpu';

export function surfaceTextures(renderer){
  const loader=new T.ImageLoader();
  const anisotropy=Math.min(8,renderer.getMaxAnisotropy());
  const maps={};
  let resolution;
  function create(color){
    const placeholder=document.createElement('canvas');
    placeholder.width=placeholder.height=1;
    const context=placeholder.getContext('2d');
    context.fillStyle=color?'#999999':'#8080ff';
    context.fillRect(0,0,1,1);
    const map=new T.CanvasTexture(placeholder);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=anisotropy;
    if(color)map.colorSpace=T.SRGBColorSpace;
    return map;
  }
  for(const kind of ['asphalt','timber','rock']){
    maps[kind]={color:create(true),normal:create(false)};
  }
  return {
    maps,
    setResolution(size){
      if(size===resolution)return;
      resolution=size;
      for(const [kind,channels] of Object.entries(maps)){
        for(const [name,map] of Object.entries(channels)){
          const path=new URL(`../assets/surfaces/${kind}-${name}-${size}.webp`,import.meta.url);
          loader.load(path.href,image=>{
            if(resolution!==size)return;
            map.image=image;
            map.needsUpdate=true;
          },undefined,()=>console.warn('Surface texture unavailable',path.pathname));
        }
      }
    }
  };
}
