import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const documentSections={
  'docs/CONTEXT_CURRENT.md':['Project intent','Training and routing','Research and memory','Evidence and gaps'],
  'AGENTS.md':['Read before changing the product','Mandatory boundaries','Required handoff'],
  'ARCHITECTURE.md':['Authority and layout','Request lifecycle','Tools and typed graph',
    'HTTP and frontend contracts','Observability and configuration','Acceptance and limitations'],
  'SECURITY.md':['Threat model','Controls and evidence','Private requests and secrets',
    'Host and process safety','Evidence, limitations and incident handling','Enforcement scope'],
  'WORKFLOW.md':['Intake and inspection','Implementation and review','Verification',
    'Local operation','Experiments and acceptance','Handoff and release'],
  'docs/DOCUMENTATION_POLICY.md':['Automated gate','When code changes','Freshness and evidence']
};
export const trackedExtraPaths=['scripts/doctor.mjs','scripts/stop_owned_runtime.py','scripts/verify_models.mjs','scripts/start_model_server.sh','scripts/runtime_owner_guard.mjs',
  'scripts/lib/trial_runtime_gate.mjs','scripts/resolve_assets.mjs','scripts/build_local_release.mjs','scripts/verify_local_release.mjs',
  'scripts/start_local_preview.mjs','scripts/install_local_release.mjs','scripts/lib/local_release.mjs','scripts/local_release_files.json',
  'scripts/lib/paired_inference.mjs','scripts/paired_inference_preflight.mjs','scripts/preserve_project_memory.mjs','scripts/import_project_memory.mjs',
  'scripts/run_constraint_profile.mjs','scripts/lib/constraint_profile.mjs'];
export function documentationSourcePaths(root){
  const paths=[];
  for(const directory of ['backend','frontend']){
    const walk=relative=>{
      for(const entry of fs.readdirSync(path.join(root,relative),{withFileTypes:true})){
        const name=`${relative}/${entry.name}`;
        if(entry.isSymbolicLink())throw Error('Source inventory contains a symlink');
        if(entry.isDirectory())walk(name);
        else if(entry.isFile()&&entry.name!=='_test.js'&&
          (directory==='backend'?/\.(js|json)$/:/\.(js|html|css)$/).test(entry.name))paths.push(name);
      }
    };walk(directory);
  }
  return paths.concat(trackedExtraPaths).sort();
}
export function checkDocumentation(root,{readText=file=>fs.readFileSync(file,'utf8'),
  exists=file=>fs.existsSync(file),sourcePaths=()=>documentationSourcePaths(root)}={}){
  root=path.resolve(root);const errors=[],documents={};
  for(const [name,sections] of Object.entries(documentSections)){
    try{documents[name]=readText(path.join(root,name));}
    catch{errors.push(`Missing document: ${name}`);continue;}
    const text=documents[name];
    if(name!=='AGENTS.md'&&!/^Reviewed: \d{4}-\d{2}-\d{2}\./m.test(text))errors.push(`Missing review date: ${name}`);
    for(const section of sections)if(!text.split('\n').includes(`## ${section}`))
      errors.push(`Missing section: ${name}: ${section}`);
    for(const match of text.matchAll(/\[[^\]\n]+\]\(([^)\n]+)\)/g)){
      const target=match[1];if(/^(https?:|mailto:|#)/.test(target))continue;
      let file;try{file=decodeURIComponent(target.split('#')[0]);}catch{errors.push(`Invalid link: ${name}`);continue;}
      const absolute=path.resolve(root,path.dirname(name),file),relative=path.relative(root,absolute);
      if(relative.startsWith('..')||path.isAbsolute(relative)||!exists(absolute))errors.push(`Broken or escaping link: ${name}: ${target}`);
    }
  }
  let baseline;
  try{baseline=JSON.parse(readText(path.join(root,'docs/documentation-baseline.json')));}
  catch{errors.push('Missing or invalid documentation baseline');return errors;}
  if(baseline.version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(baseline.reviewed??'')||
    !baseline.sources||typeof baseline.sources!=='object'||Array.isArray(baseline.sources)){
    errors.push('Invalid documentation baseline schema');return errors;
  }
  let sources;try{sources=sourcePaths();}catch{errors.push('Source inventory unavailable');return errors;}
  if(!Array.isArray(sources)||sources.some(file=>typeof file!=='string')){errors.push('Invalid source inventory');return errors;}
  const overview=['ARCHITECTURE.md','SECURITY.md','WORKFLOW.md'].map(name=>documents[name]??'').join('\n');
  for(const file of sources){
    if(!Object.hasOwn(baseline.sources,file)){errors.push(`Unreviewed source addition: ${file}`);continue;}
    const expected=baseline.sources[file];
    if(typeof expected!=='string'||! /^[a-f0-9]{64}$/.test(expected)){errors.push(`Invalid source fingerprint: ${file}`);continue;}
    try{
      const actual=crypto.createHash('sha256').update(readText(path.join(root,file))).digest('hex');
      if(actual!==expected)errors.push(`Documentation review required for changed source: ${file}`);
    }catch{errors.push(`Source unavailable: ${file}`);}
    if(!overview.includes(`](${file})`))errors.push(`Undocumented module: ${file}`);
  }
  for(const file of Object.keys(baseline.sources))if(!sources.includes(file))errors.push(`Stale source fingerprint: ${file}`);
  return errors;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==2)throw Error('Documentation check accepts no write or refresh flags');
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  const errors=checkDocumentation(root);
  if(errors.length){for(const error of errors)console.error(error);process.exitCode=1;}
  else console.log('Documentation references, module coverage and reviewed source fingerprints passed. Not semantic or release certification.');
}
