import path from 'node:path';
import os from 'node:os';

const tiers=new Set(['1B','3B','4B','7B','8B','9B']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw Object.assign(new Error('ASSET_CONFIGURATION_INVALID'),{code:'ASSET_CONFIGURATION_INVALID'});};
const safe=value=>typeof value==='string'&&value.length>0&&Buffer.byteLength(value,'utf8')<=4096&&!/[\x00-\x1f\x7f]/.test(value);
function absolute(value) {if(!safe(value)||!path.isAbsolute(value))fail();return path.normalize(value);}
const contains=(parent,child)=>{const relative=path.relative(parent,child);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));};
const overlaps=(a,b)=>contains(a,b)||contains(b,a);
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
function relativeModel(value) {
  if(!safe(value)||value.length>512||!value.startsWith('models/')||value.includes('\\')
    ||path.posix.normalize(value)!==value||!value.endsWith('.gguf')
    ||value.split('/').some(component=>!component||component==='.'||component==='..'))fail();
  return value.slice('models/'.length);
}

// Configuration only: no filesystem probe, model hash, download, process or
// credential read. Lexical containment is not canonical filesystem identity.
export function resolveModelAssets({registry,projectRoot,env=process.env,homeDir=os.homedir(),runtimePath}={}) {
  const root=absolute(projectRoot),home=absolute(homeDir);
  if(!object(registry)||!object(registry.runtime)||!object(registry.tiers)||!object(env)
    ||!Object.keys(registry.tiers).length||Object.keys(registry.tiers).some(tier=>!tiers.has(tier)))fail();
  const modelDir=absolute(Object.hasOwn(env,'CHLOQ_MODEL_DIR')?env.CHLOQ_MODEL_DIR:path.join(root,'models'));
  const protectedDirs=[path.join(home,'.chloq'),
    absolute(env.CHLOQ_KEYSTORE_DIR||path.join(home,'.chloq')),
    absolute(env.CHLOQ_PROJECT_MEMORY_DIR??path.join(home,'.local','share','chloq','project-memory'))];
  if(modelDir===path.parse(modelDir).root||contains(modelDir,root)
    ||['backend','frontend','scripts','logs','.git'].some(name=>overlaps(modelDir,path.join(root,name)))
    ||protectedDirs.some(directory=>overlaps(modelDir,directory)))fail();
  const configuredRuntime=registry.runtime.executable;
  const fallbackRuntime=configuredRuntime===null
    ?path.join(home,'.local','bin',process.platform==='win32'?'llama.exe':'llama')
    :configuredRuntime;
  const executable=absolute(runtimePath!==undefined?runtimePath:
    Object.hasOwn(env,'CHLOQ_LLAMA_BIN')?env.CHLOQ_LLAMA_BIN:fallbackRuntime);
  if(protectedDirs.some(directory=>contains(directory,executable)))fail();
  const resolved={},seen=new Set();
  for(const [tier,model] of Object.entries(registry.tiers)) {
    if(!object(model)||(model.companionPaths!==undefined&&!Array.isArray(model.companionPaths))||(model.companionPaths?.length??0)>16
      ||(model.companionSha256!==undefined&&!object(model.companionSha256)))fail();
    const companions=model.companionPaths??[],hashes=model.companionSha256??{};
    if(Object.keys(hashes).length!==companions.length||!Array.from(companions).every(file=>typeof file==='string'&&Object.hasOwn(hashes,file)))fail();
    const files=[{relativePath:model.path,sha256:model.sha256},...Array.from(companions,file=>({relativePath:file,sha256:hashes[file]}))].map(file=>{
      const relative=relativeModel(file.relativePath),target=path.join(modelDir,relative);
      if(!safe(target)||seen.has(target)||!contains(modelDir,target)||typeof file.sha256!=='string'||!/^[a-f0-9]{64}$/.test(file.sha256))fail();
      seen.add(target);return {...file,path:target};
    });
    resolved[tier]={...structuredClone(model),path:files[0].path,companionPaths:files.slice(1).map(file=>file.path),files};
  }
  return freeze({modelDir,runtimePath:executable,runtime:{...structuredClone(registry.runtime),executable},tiers:resolved});
}

// Callers independently prove PID/start/boot and executable identity. A directory
// prefix, companion or duplicate flag is never a registered primary launch.
export function modelTierFromCommand(args,assets) {
  if(!Array.isArray(args)||!args.every(value=>typeof value==='string')||args[1]!=='serve'
    ||args.filter(value=>value==='--model').length!==1
    ||args.some(value=>value.startsWith('-m')||value.startsWith('--model=')))return null;
  const index=args.indexOf('--model'),file=args[index+1];
  if(typeof file!=='string')return null;
  return Object.entries(assets.tiers).find(([,model])=>model.path===file)?.[0]??null;
}
