import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {getModelRegistry} from '../../backend/modelRegistry.js';
import {resolveModelAssets} from '../../backend/modelAssets.js';

export function installRegularModelStats({paths,available=()=>true,size=2000000000}={}) {
  if(!paths) {
    const projectRoot=fileURLToPath(new URL('../../',import.meta.url));
    const assets=resolveModelAssets({projectRoot,registry:getModelRegistry()});
    paths=new Map(Object.entries(assets.tiers).flatMap(([tier,model])=>
      model.files.map(file=>[file.path,tier])));
  }
  const real=fs.lstatSync;
  fs.lstatSync=function(file,...options) {
    const name=String(file);
    if(!paths.has(name))return real.call(this,file,...options);
    if(!available(paths.get(name))) {
      if(options[0]?.throwIfNoEntry===false)return undefined;
      throw Object.assign(Error('Synthetic model is absent'),{code:'ENOENT'});
    }
    return {size,nlink:1,isFile:()=>true,isSymbolicLink:()=>false};
  };
  return ()=>{fs.lstatSync=real;};
}
