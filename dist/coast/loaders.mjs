import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
// Optional asset pipeline. The initial scene has no model or texture downloads.
export function assetLoaders(renderer){
  const ktx=new KTX2Loader().setTranscoderPath(new URL('./vendor/addons/libs/basis/',import.meta.url).href);
  ktx.detectSupport(renderer);
  return {ktx,gltf:new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder)};
}
