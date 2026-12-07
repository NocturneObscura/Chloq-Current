import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Test I/O facade only. Production receives no flags, environment overrides or
// authentication exemptions. Every backing file belongs to this installation.
export function installRuntimeAuthFixture({root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),readArgs,
  authFileName='f'.repeat(32)+'.key'}={}){
  if(!/^[a-f0-9]{32}\.key$/.test(authFileName))throw Error('Invalid fixture auth filename');
  const read=fs.readFileSync,open=fs.openSync,lstat=fs.lstatSync,realpath=fs.realpathSync,
    write=fs.writeFileSync,remove=fs.rmSync;
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-runtime-auth-fixture-'));
  const actualDirectory=path.join(temp,'auth');fs.mkdirSync(actualDirectory,{mode:0o700});
  const actualKey=path.join(actualDirectory,authFileName);
  const fd=open(actualKey,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY,0o600);
  try{write(fd,'a'.repeat(64)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  const directory=path.join(root,'logs','runtime-auth'),authFile=path.join(directory,authFileName);
  const identityPath=path.join(root,'logs','llama-server.pid.identity');
  const map=file=>String(file)===directory?actualDirectory:String(file)===authFile?actualKey:file;
  const pids=new Set();
  const eligible=pid=>{
    if(pids.has(pid))return true;
    try{const value=JSON.parse(read(identityPath,'utf8'));if(value.pid===pid){pids.add(pid);return true;}}catch{/* Missing identities stay missing. */}
    return false;
  };
  const appendFlags=value=>{
    const args=Array.isArray(value)?[...value]:String(value).split('\0').filter(Boolean);
    if(!args.includes('--api-key-file'))args.push('--api-key-file',authFile);
    if(!args.includes('--cors-origins'))args.push('--cors-origins','localhost');
    if(!args.includes('--no-webui'))args.push('--no-webui');
    return args.join('\0')+'\0';
  };
  fs.readFileSync=function(file,...options){
    const name=String(file);
    if(name===identityPath){
      const raw=read.call(this,file,...options),value=JSON.parse(String(raw));
      if(Number.isInteger(value.pid)&&value.pid>1)pids.add(value.pid);
      const text=JSON.stringify({...value,...(!Object.hasOwn(value,'authFile')?{authFile}:{})});
      return Buffer.isBuffer(raw)?Buffer.from(text):text;
    }
    const match=/^\/proc\/(\d+)\/cmdline$/.exec(name);
    if(match&&eligible(Number(match[1]))){
      const raw=readArgs?readArgs(Number(match[1])):read.call(this,file,...options),text=appendFlags(raw);
      return Buffer.isBuffer(raw)?Buffer.from(text):text;
    }
    return read.call(this,map(file),...options);
  };
  fs.openSync=function(file,...options){
    const match=/^\/proc\/(\d+)\/cmdline$/.exec(String(file));
    if(match&&eligible(Number(match[1]))){
      const text=fs.readFileSync(file,'utf8'),target=path.join(temp,`proc-${match[1]}.cmdline`);
      write(target,text,{mode:0o600});return open.call(this,target,...options);
    }
    return open.call(this,map(file),...options);
  };
  fs.lstatSync=function(file,...options){return lstat.call(this,map(file),...options);};
  const virtualRealpath=function(file,...options){
    if(map(file)!==file){realpath.call(this,map(file),...options);return options[0]?.encoding==='buffer'?Buffer.from(String(file)):String(file);}
    return realpath.call(this,file,...options);
  };
  virtualRealpath.native=virtualRealpath;fs.realpathSync=virtualRealpath;
  let restored=false;
  const cleanup=()=>remove(temp,{recursive:true,force:true});
  const restore=()=>{
    if(restored)return;restored=true;
    fs.readFileSync=read;fs.openSync=open;fs.lstatSync=lstat;fs.realpathSync=realpath;
    process.removeListener('exit',cleanup);cleanup();
  };
  process.once('exit',cleanup);
  return {authFile,directory,restore};
}
