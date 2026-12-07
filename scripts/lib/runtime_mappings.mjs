import fs from 'node:fs';
import path from 'node:path';
import {processIdentity,sameProcess} from '../../backend/processIdentity.js';

// Only scoped public experiments call this. No memory contents, addresses,
// prompts or arbitrary process inventories are returned.
export function runtimeMappingVerdict(text,expected,directory){
  if(typeof text!=='string'||Buffer.byteLength(text)>262144)return {status:'unavailable'};
  const files=new Set();
  for(const line of text.trim().split('\n')){
    const match=line.match(/^[a-f0-9]+-[a-f0-9]+\s+[-rwxps]{4}\s+[a-f0-9]+\s+[a-f0-9]+:[a-f0-9]+\s+(\d+)\s*(.*)$/);
    if(!match)return {status:'unavailable'};
    const [,inode,file]=match,name=path.basename(file);
    if(name!=='llama'&&!/^lib(?:ggml|llama|mtmd).*\.so(?:\.[\d.]+)?$/.test(name)){
      // A deleted runtime mapping must not disappear from the provenance check.
      if(/\/(?:llama|lib(?:ggml|llama|mtmd)[^/]*) \(deleted\)$/.test(file))return {status:'mismatch'};
      continue;
    }
    if(!Object.hasOwn(expected,name)||![`/runtime/${name}`,path.join(directory,name)].includes(file)
      ||String(expected[name])!==inode)return {status:'mismatch'};
    files.add(name);
  }
  const names=[...files].sort();
  return {status:names.includes('llama')&&names.some(name=>name.startsWith('libggml-cpu-'))?'verified':'pending',files:names};
}
export function readBoundedScopedFile(file,{read=fs.readSync,limit=262144}={}){
  const fd=fs.openSync(file,'r');
  try{const buffer=Buffer.alloc(limit+1);let size=0,count;
    while((count=read(fd,buffer,size,buffer.length-size,null))>0){
      size+=count;if(size>limit)throw Error('Scoped provenance size limit');
    }
    return buffer.subarray(0,size).toString('utf8');
  }finally{fs.closeSync(fd);}
}
export function readScopedRuntimeMappings(group,unit,directory){
  if(!/^chloq-rd9b-\d+\.service$/.test(unit)||typeof group!=='string'||!group.startsWith('/')
    ||path.basename(group)!==unit||group.split('/').some(part=>['.','..'].includes(part)))
    throw Error('Invalid owned runtime provenance scope');
  const expected=Object.create(null);
  for(const name of fs.readdirSync(directory)){
    const entry=path.join(directory,name),stat=fs.lstatSync(entry);
    if(stat.isFile())expected[name]=String(stat.ino);
  }
  const pids=readBoundedScopedFile(path.join('/sys/fs/cgroup',group,'cgroup.procs')).trim().split('\n');
  if(pids.length>32||pids.some(pid=>!/^\d+$/.test(pid)))throw Error('Invalid scoped PID inventory');
  for(const raw of pids){
    const pid=Number(raw);let identity,exe;
    try{identity=processIdentity(pid);exe=fs.readlinkSync(`/proc/${pid}/exe`);}catch{continue;}
    if(path.basename(exe)!=='llama')continue;
    if(!readBoundedScopedFile(`/proc/${pid}/cgroup`).trim().split('\n').includes(`0::${group}`))throw Error('Scoped PID moved');
    const verdict=runtimeMappingVerdict(readBoundedScopedFile(`/proc/${pid}/maps`),expected,directory);
    if(!sameProcess(identity,processIdentity(pid)))throw Error('Scoped PID identity changed');
    return {...verdict,identity};
  }
  return {status:'pending',files:[]};
}
