#!/usr/bin/env node
import {importProjectMemory,importNotice} from '../backend/projectMemoryImport.js';

const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help') {
  console.log('Usage: node scripts/import_project_memory.mjs --input /absolute/preserved-project.json --project project-id --approved-sha256 REVIEWED_RAW_FILE_SHA256 --approve-historical-copy --destination-dir /absolute/new-private-container\n'+importNotice);
} else {
  const names={'--input':'inputFile','--project':'projectId','--approved-sha256':'approvedSha256','--destination-dir':'destinationDir'},options={};let valid=true;
  for(let i=0;i<args.length;i++) {
    if(args[i]==='--approve-historical-copy') {
      if(Object.hasOwn(options,'approveHistoricalCopy')){valid=false;break;}
      options.approveHistoricalCopy=true;continue;
    }
    if(!Object.hasOwn(names,args[i])||Object.hasOwn(options,names[args[i]])||typeof args[i+1]!=='string'||args[i+1].startsWith('--')){valid=false;break;}
    options[names[args[i]]]=args[++i];
  }
  if(!valid){console.log(JSON.stringify({status:'REFUSED',code:'MEMORY_IMPORT_ARGUMENTS',activated:false,outputMayContainCopy:false,notice:importNotice}));process.exitCode=1;}
  else {
    try {console.log(JSON.stringify(await importProjectMemory(options)));}
    catch(error) {
      const allowed=new Set(['MEMORY_PRIVATE_FORBIDDEN','MEMORY_REQUEST_INVALID','MEMORY_IMPORT_APPROVAL_REQUIRED','MEMORY_IMPORT_APPROVAL_MISMATCH','MEMORY_IMPORT_INPUT_UNSAFE','MEMORY_IMPORT_INPUT_UNAVAILABLE','MEMORY_IMPORT_INPUT_CHANGED','MEMORY_IMPORT_INPUT_TOO_LARGE','MEMORY_IMPORT_INPUT_INVALID','MEMORY_IMPORT_EMPTY_PROJECT','MEMORY_IMPORT_DESTINATION_UNSAFE','MEMORY_IMPORT_INCOMPLETE']);
      console.log(JSON.stringify({status:'REFUSED',code:allowed.has(error.code)?error.code:'MEMORY_IMPORT_UNAVAILABLE',activated:false,outputMayContainCopy:error.outputMayContainCopy===true,notice:importNotice}));process.exitCode=1;
    }
  }
}
