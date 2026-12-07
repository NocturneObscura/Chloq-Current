import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {processIdentity,sameProcess} from './processIdentity.js';
import {runtimeLoggingIsPrivate} from './runtimePrivacy.js';

const defaultDirectory=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','logs','runtime-auth');
const unavailable=()=>Object.assign(new Error('RUNTIME_ACCESS_UNAVAILABLE'),{code:'RUNTIME_ACCESS_UNAVAILABLE'});
const stable=(a,b)=>['dev','ino','mode','nlink','uid','gid','size','mtimeNs','ctimeNs'].every(key=>a[key]===b[key]);
const owner=()=>BigInt(process.getuid());
function privateDirectory(directory){
  if(typeof directory!=='string'||!path.isAbsolute(directory)||path.resolve(directory)!==directory
    ||fs.realpathSync(directory)!==directory)throw unavailable();
  const stat=fs.lstatSync(directory,{bigint:true});
  if(!stat.isDirectory()||stat.uid!==owner()||(stat.mode&0o7777n)!==0o700n)throw unavailable();
  return stat;
}
const privateFile=stat=>stat.isFile()&&stat.uid===owner()&&stat.nlink===1n&&(stat.mode&0o7777n)===0o600n&&stat.size===65n;
function runtimeArgs(pid){
  const fd=fs.openSync(`/proc/${pid}/cmdline`,fs.constants.O_RDONLY);
  try{
    const buffer=Buffer.alloc(65537),length=fs.readSync(fd,buffer,0,buffer.length,0);
    if(!length||length===buffer.length)throw unavailable();
    const args=buffer.subarray(0,length).toString('utf8').split('\0');
    if(args.at(-1)==='')args.pop();
    return args;
  }finally{fs.closeSync(fd);}
}
function safeArgs(args,authFile){
  if(!Array.isArray(args)||args.some(arg=>typeof arg!=='string')||args.length>4096
    ||!runtimeLoggingIsPrivate(args))throw unavailable();
  for(const [flag,value] of [['--api-key-file',authFile],['--cors-origins','localhost']]){
    if(args.filter(arg=>arg===flag).length!==1||args[args.indexOf(flag)+1]!==value
      ||args.some(arg=>arg.startsWith(flag+'=')))throw unavailable();
  }
  if(args.some(arg=>arg==='--api-key'||arg.startsWith('--api-key=')
    ||['--ui','--webui','--no-ui'].some(flag=>arg===flag||arg.startsWith(flag+'=')))
    ||args.filter(arg=>arg==='--no-webui').length!==1||args.some(arg=>arg.startsWith('--no-webui=')))throw unavailable();
}

// The returned path is safe for argv. Its random bearer value remains file-only.
export function createRuntimeAuthorization({directory=defaultDirectory}={}){
  let fd,authFile,created=false;
  try{
    if(typeof directory!=='string'||!path.isAbsolute(directory)||path.resolve(directory)!==directory)throw unavailable();
    fs.mkdirSync(directory,{recursive:true,mode:0o700});privateDirectory(directory);
    authFile=path.join(directory,crypto.randomBytes(16).toString('hex')+'.key');
    fd=fs.openSync(authFile,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);created=true;
    fs.writeFileSync(fd,crypto.randomBytes(32).toString('hex')+'\n');fs.fsyncSync(fd);
    if(!privateFile(fs.fstatSync(fd,{bigint:true})))throw unavailable();
    privateDirectory(directory);return authFile;
  }catch{
    if(created)try{fs.unlinkSync(authFile);}catch{/* Only this exclusively created key. */}
    throw unavailable();
  }finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{throw unavailable();}}
}

// Caller independently verifies the runtime executable/model ownership. Test
// injections are trusted code; defaults inspect this exact PID/start/boot identity.
export function runtimeAuthorization(identity,{directory=defaultDirectory,readIdentity=processIdentity,readArgs=runtimeArgs}={}){
  let fd;
  try{
    const expected={pid:identity.pid,startTime:identity.startTime,bootId:identity.bootId},authFile=identity.authFile;
    const directoryStat=privateDirectory(directory);
    if(typeof authFile!=='string'||path.dirname(authFile)!==directory
      ||!(/^[a-f0-9]{32}\.key$/).test(path.basename(authFile))||authFile!==path.join(directory,path.basename(authFile))
      ||!sameProcess(expected,readIdentity(expected.pid)))throw unavailable();
    const args=readArgs(expected.pid);safeArgs(args,authFile);
    const before=fs.lstatSync(authFile,{bigint:true});if(!privateFile(before))throw unavailable();
    fd=fs.openSync(authFile,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    const opened=fs.fstatSync(fd,{bigint:true});if(!privateFile(opened)||!stable(before,opened))throw unavailable();
    const buffer=Buffer.alloc(66),length=fs.readSync(fd,buffer,0,buffer.length,0);
    if(length!==65||!(/^[a-f0-9]{64}\n$/).test(buffer.subarray(0,length).toString('utf8')))throw unavailable();
    if(!sameProcess(expected,readIdentity(expected.pid)))throw unavailable();
    const currentArgs=readArgs(expected.pid);safeArgs(currentArgs,authFile);
    if(JSON.stringify(args)!==JSON.stringify(currentArgs)||!stable(opened,fs.fstatSync(fd,{bigint:true}))
      ||!stable(opened,fs.lstatSync(authFile,{bigint:true}))||!stable(directoryStat,privateDirectory(directory)))throw unavailable();
    return {Authorization:'Bearer '+buffer.subarray(0,64).toString('ascii')};
  }catch{throw unavailable();}
  finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{throw unavailable();}}
}
