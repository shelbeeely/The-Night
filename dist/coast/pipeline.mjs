import {windshield} from './windshield.mjs';
import * as T from 'three/webgpu';
import {pass,mrt,output,normalView,mix,float,vec4} from 'three/tsl';
import {ao} from 'three/addons/tsl/display/GTAONode.js';
import {bloom} from 'three/addons/tsl/display/BloomNode.js';
import {fxaa} from 'three/addons/tsl/display/FXAANode.js';
export function pipeline(renderer,scene,camera,wipers,lightweight=false){
  const beauty=pass(scene,camera);
  const glass=windshield(wipers);
  const post=new T.PostProcessing(renderer);
  if(lightweight){
    const color=beauty.getTextureNode('output');
    const hdr=color.sample(glass.uv).rgb;
    post.outputNode=vec4(hdr.mul(float(1).sub(glass.blade.mul(.82))).add(glass.bead.mul(.028)),1);
    return {post,glow:{strength:{value:0}},setAmbientOcclusion(){}};
  }
  beauty.setMRT(mrt({output,normal:normalView}));
  const color=beauty.getTextureNode('output');
  const occlusion=ao(beauty.getTextureNode('depth'),beauty.getTextureNode('normal'),camera);
  occlusion.resolutionScale=.5;
  occlusion.radius.value=.65;
  const glow=bloom(color,.25,.45,1.15);
  const hdr=color.sample(glass.uv).rgb.mul(mix(.80,1,occlusion.getTextureNode().r)).add(glow.rgb);
  post.outputNode=fxaa(vec4(hdr.mul(float(1).sub(glass.blade.mul(.82))).add(glass.bead.mul(.028)),1));
  function setAmbientOcclusion(scale,samples){
    occlusion.resolutionScale=scale;
    occlusion.samples.value=samples;
  }
  return {post,glow,setAmbientOcclusion};
}
