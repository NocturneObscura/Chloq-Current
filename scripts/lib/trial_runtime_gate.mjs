import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

// Experimental model execution is held until the native load crash has been
// investigated. Changing a path or replacing a binary does not establish safety.
const crashedRuntimeSha256='0b0c55d6ee4e6a7511b90f75deee67e9838f7bc05c0d4e814325dcfabccc3779';
export const officialRuntimeDirectory='/home/nocturneobscura/.cache/chloq-runtime-diagnostics/llama-b11200';
const officialRuntimeSha256='03ca7cf8c26a7c1ea28f2430c12a8d55f10ca228751513eb7a217db663be4c43';
const officialBundleFingerprint='bccd0c33ff8091e329063791386bb464ba3b1eae0678e49163a9428adb4dfcfc';
// Negative launch hold only. Absence from this hold is not runtime qualification.
export function runtimeLaunchHold(sha256){
  if(typeof sha256!=='string'||! /^[a-f0-9]{64}$/.test(sha256))return 'RUNTIME_IDENTITY_UNAVAILABLE';
  if(sha256===crashedRuntimeSha256)return 'NATIVE_LOAD_CRASH_UNRESOLVED';
  if(sha256===officialRuntimeSha256)return 'DIAGNOSTIC_RUNTIME_NOT_PRODUCTION_QUALIFIED';
  return null;
}
export function boundedRuntimeIdentity(runtime) {
  let fd;
  try {
    fd=fs.openSync(runtime,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
    const stat=fs.fstatSync(fd),limit=32*1024*1024;
    if(!stat.isFile()||stat.size<=0||stat.size>limit)return null;
    const hash=crypto.createHash('sha256'),buffer=Buffer.alloc(262144);
    let total=0,read;
    while((read=fs.readSync(fd,buffer,0,buffer.length,null))>0){
      total+=read;if(total>limit||total>stat.size)return null;
      hash.update(buffer.subarray(0,read));
    }
    const after=fs.fstatSync(fd);
    if(total!==stat.size||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs
      ||after.ctimeMs!==stat.ctimeMs)return null;
    return hash.digest('hex');
  }catch{return null;}
  finally{if(fd!==undefined)fs.closeSync(fd);}
}
export function runtimeBundleFingerprint(directory) {
  try {
    if(!fs.lstatSync(directory).isDirectory())return null;
    const names=fs.readdirSync(directory).sort();
    if(!names.length||names.length>100)return null;
    const records=[];let total=0;
    for(const name of names){
      const entry=path.join(directory,name),stat=fs.lstatSync(entry);
      if(stat.isSymbolicLink()){
        const link=fs.readlinkSync(entry);
        if(!names.includes(link)||path.basename(link)!==link)return null;
        records.push([name,{link}]);
      }else{
        total+=stat.size;if(!stat.isFile()||total>128*1024*1024)return null;
        const sha256=boundedRuntimeIdentity(entry);if(!sha256)return null;
        records.push([name,{bytes:stat.size,sha256}]);
      }
    }
    return crypto.createHash('sha256').update(JSON.stringify(records)).digest('hex');
  }catch{return null;}
}
export function trialRuntimeGate(sha256,{officialDiagnostic=false,bundleFingerprint=null}={}) {
  if(typeof sha256!=='string'||! /^[a-f0-9]{64}$/.test(sha256))
    return {admitted:false,reason:'RUNTIME_IDENTITY_UNAVAILABLE'};
  if(sha256===crashedRuntimeSha256)
    return {admitted:false,reason:'NATIVE_LOAD_CRASH_UNRESOLVED'};
  if(officialDiagnostic&&sha256===officialRuntimeSha256&&bundleFingerprint===officialBundleFingerprint)
    return {admitted:true,reason:'PINNED_OFFICIAL_DIAGNOSTIC_ONLY'};
  return {admitted:false,reason:'RUNTIME_NOT_REVIEWED'};
}
