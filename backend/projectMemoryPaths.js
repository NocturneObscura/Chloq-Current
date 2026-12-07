import nativeFs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {isPrivateExecution} from './privacyBoundary.js';
import {fail} from './projectMemorySchema.js';

const absolute=value=>typeof value==='string'&&path.isAbsolute(value)&&value.length<=4096&&!/[\x00-\x1f\x7f]/.test(value);
// Extra roots can describe already-supported legacy source paths. They only
// add exclusions; do not apply the stricter new artifact-leaf character rule.
const protectedRoot=value=>typeof value==='string'&&path.isAbsolute(value)&&value.length<=4096&&!value.includes('\0');
const inside=(child,parent)=>{const relative=path.relative(parent,child);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));};
const guard=()=>{if(isPrivateExecution())fail('MEMORY_PRIVATE_FORBIDDEN');};

// For inert input/output locations, never the selected active source store.
// Pure path policy: no filesystem access, bypass switch or path resolution I/O.
export function normalizeMemoryDataPath(value,extraProtectedRoots=[]) {
  guard();
  if(!absolute(value)||!Array.isArray(extraProtectedRoots)||extraProtectedRoots.length>16
    ||extraProtectedRoots.some(root=>!protectedRoot(root)))fail('MEMORY_STORAGE_UNSAFE');
  const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  const configuredMemoryRoot=process.env.CHLOQ_PROJECT_MEMORY_DIR,models=process.env.CHLOQ_MODEL_DIR;
  if((configuredMemoryRoot!==undefined&&!absolute(configuredMemoryRoot))||(models!==undefined&&!absolute(models)))fail('MEMORY_STORAGE_UNSAFE');
  const target=path.resolve(value),roots=[sourceRoot,path.join(os.homedir(),'.chloq'),
    path.resolve(process.env.CHLOQ_KEYSTORE_DIR||path.join(os.homedir(),'.chloq')),
    path.resolve(models??path.join(sourceRoot,'models')),
    path.join(os.homedir(),'.local','share','chloq','project-memory'),
    ...(configuredMemoryRoot===undefined?[]:[path.resolve(configuredMemoryRoot)]),...extraProtectedRoots.map(root=>path.resolve(root))];
  if(roots.some(root=>inside(target,root)||inside(root,target)))fail('MEMORY_STORAGE_UNSAFE');
  return {target,parent:path.dirname(target)};
}

// Observe only bounded ancestor names and marker metadata. Never open contents,
// discover home contents, create a directory or mutate ownership evidence.
export function assertMemoryDataAncestors(parent,fs=nativeFs) {
  guard();if(!absolute(parent))fail('MEMORY_STORAGE_UNSAFE');
  const stat=name=>{try{return fs.lstatSync(name,{bigint:true});}catch(error){if(error?.code==='ENOENT')return null;fail('MEMORY_STORAGE_UNSAFE');}};
  let current=path.parse(parent).root;const ancestors=[current];
  for(const component of parent.slice(current.length).split(path.sep).filter(Boolean)){current=path.join(current,component);ancestors.push(current);}
  for(const ancestor of ancestors) {
    const entry=stat(ancestor);
    if(!entry?.isDirectory()||entry.isSymbolicLink())fail('MEMORY_STORAGE_UNSAFE');
    if(['.git','store.json','.recall-owner','.mutation-lock','.stage'].some(name=>stat(path.join(ancestor,name))))fail('MEMORY_STORAGE_UNSAFE');
  }
}
