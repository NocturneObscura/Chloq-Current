#!/usr/bin/env node
import {preserveProject,preservationNotice} from '../backend/projectMemoryExport.js';

const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help') {
  console.log('Usage: node scripts/preserve_project_memory.mjs --source-dir /absolute/records --project project-id --destination-dir /absolute/new-private-folder\n'+preservationNotice);
} else {
  const options={},names={'--source-dir':'sourceDir','--project':'projectId','--destination-dir':'destinationDir'};
  let valid=args.length===6;
  for(let i=0;i<args.length;i+=2) {
    const name=Object.hasOwn(names,args[i])?names[args[i]]:null;
    if(!name||Object.hasOwn(options,name)||typeof args[i+1]!=='string'||args[i+1].startsWith('--')){valid=false;break;}
    options[name]=args[i+1];
  }
  if(!valid) {
    console.log(JSON.stringify({status:'REFUSED',code:'MEMORY_EXPORT_ARGUMENTS',activated:false,outputMayContainCopy:false,notice:preservationNotice}));process.exitCode=1;
  } else {
    try {console.log(JSON.stringify(await preserveProject(options)));}
    catch(error) {
      const allowed=new Set(['MEMORY_REQUEST_INVALID','MEMORY_PRIVATE_FORBIDDEN','MEMORY_NOTE_NOT_FOUND','MEMORY_STORAGE_UNSAFE','MEMORY_STORAGE_CORRUPT','MEMORY_STORAGE_UNAVAILABLE','MEMORY_QUOTA_EXCEEDED','MEMORY_RECOVERY_REQUIRED','MEMORY_EXPORT_CHANGED','MEMORY_EXPORT_DESTINATION_UNSAFE','MEMORY_EXPORT_INCOMPLETE','MEMORY_STORE_BUSY']);
      console.log(JSON.stringify({status:'REFUSED',code:allowed.has(error.code)?error.code:'MEMORY_STORAGE_UNAVAILABLE',activated:false,outputMayContainCopy:error.outputMayContainCopy===true,notice:preservationNotice}));process.exitCode=1;
    }
  }
}
