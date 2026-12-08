import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createProjectMemoryStore} from '../../backend/projectMemoryStore.js';

const code=e=>/^(?:E[A-Z]+|MEMORY_[A-Z_]+)$/.test(e?.code??'')?e.code:'UNCLASSIFIED';
function check(operation){
  try{return {ok:true,value:operation()};}
  catch(error){return {ok:false,code:code(error)};}
}
function flush(target){
  let descriptor,opened=false;
  try {
    descriptor=fs.openSync(target,fs.constants.O_RDONLY);
    opened=true;fs.fsyncSync(descriptor);return {opened,flushed:true};
  } catch(error){return {opened,flushed:false,code:code(error)};}
  finally {if(descriptor!==undefined)fs.closeSync(descriptor);}
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-platform-storage-probe-'));
const report={scope:'synthetic-storage-platform-probe',platform:process.platform,architecture:process.arch,node:process.versions.node};
try {
  const permissions=path.join(root,'permissions');
  fs.mkdirSync(permissions,{mode:0o700});
  const file=path.join(permissions,'fixture');
  fs.writeFileSync(file,'synthetic-only',{mode:0o600,flag:'wx'});
  report.modeObserved={directory:(fs.statSync(permissions).mode&0o777).toString(8),
    file:(fs.statSync(file).mode&0o777).toString(8)};
  report.modeAfterChmod=check(()=>{
    fs.chmodSync(permissions,0o700);fs.chmodSync(file,0o600);
    return [(fs.statSync(permissions).mode&0o777).toString(8),(fs.statSync(file).mode&0o777).toString(8)];
  });
  report.fileFlush=flush(file);
  report.directoryFlush=flush(permissions);

  const note={text:'Synthetic lighthouse fixture',approved:true,
    source:{label:'Fixture',reference:'fixture:lighthouse',excerpt:'Synthetic lighthouse fixture'}};
  const project='storage-probe';
  report.store=[];
  for(const precreate of [true,false]){
    const storePath=path.join(root,precreate?'precreated':'fresh');
    if(precreate)fs.mkdirSync(storePath,{mode:0o700});
    try{
      const saved=await createProjectMemoryStore({rootDir:storePath}).put(project,note,null);
      const reopened=await createProjectMemoryStore({rootDir:storePath}).list(project);
      report.store.push({precreate,acknowledged:true,reopenedExact:
        reopened.revision===saved.revision&&reopened.notes.length===1&&reopened.notes[0].text===note.text});
    }catch(error){
      report.store.push({precreate,acknowledged:false,code:code(error),filesPresent:
        fs.existsSync(storePath)?fs.readdirSync(storePath).length:0});
    }
  }
}finally{
  fs.rmSync(root,{recursive:true,force:true});
}
report.cleaned=!fs.existsSync(root);
console.log(JSON.stringify(report));
if(!report.cleaned||report.store.length!==2)process.exitCode=2;
if(process.env.CI==='true'&&process.platform==='linux'&&
   (!report.directoryFlush.flushed||report.store.some(row=>!row.acknowledged||!row.reopenedExact)))process.exitCode=2;
