import fs from 'node:fs';
import crypto from 'node:crypto';

const failure=code=>Object.assign(Error('Pinned artifact rejected'),{code});
export const artifactDigest=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
export function validateResumeManifest(state,pin,chunkBytes){
  if(!state||state.version!==1||state.revision!==pin.revision||state.sha256!==pin.sha256
    ||state.bytes!==pin.bytes||state.chunkBytes!==chunkBytes||!Array.isArray(state.chunks)
    ||state.chunks.length>Math.ceil(pin.bytes/chunkBytes))throw failure('PINNED_INTEGRITY_REJECTED');
  let offset=0;
  for(const chunk of state.chunks){
    if(chunk.start!==offset||chunk.bytes!==Math.min(chunkBytes,pin.bytes-offset)
      ||! /^[a-f0-9]{64}$/.test(chunk.sha256))throw failure('PINNED_INTEGRITY_REJECTED');
    offset+=chunk.bytes;
  }
  if(offset!==state.offset||offset>pin.bytes)throw failure('PINNED_INTEGRITY_REJECTED');
  return offset;
}
export function verifyResumeFile(file,state,pin,chunkBytes,{check=()=>{}}={}){
  validateResumeManifest(state,pin,chunkBytes);
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
    const before=fs.fstatSync(fd);
    if(!before.isFile()||before.size!==state.offset)throw failure('PINNED_INTEGRITY_REJECTED');
    const whole=crypto.createHash('sha256');
    for(const chunk of state.chunks){
      check();
      const buffer=Buffer.alloc(chunk.bytes);let offset=0;
      while(offset<buffer.length){const n=fs.readSync(fd,buffer,offset,buffer.length-offset,chunk.start+offset);
        if(!n)throw failure('PINNED_INTEGRITY_REJECTED');offset+=n;}
      if(artifactDigest(buffer)!==chunk.sha256)throw failure('PINNED_INTEGRITY_REJECTED');
      whole.update(buffer);
      check();
    }
    const after=fs.fstatSync(fd);
    if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)
      throw failure('PINNED_INTEGRITY_REJECTED');
    return {digest:whole.digest('hex'),identity:{dev:after.dev,ino:after.ino}};
  }finally{fs.closeSync(fd);}
}
export async function readPinnedRange(fetch,url,{start,bytes,chunkBytes,signal}){
  const length=Math.min(chunkBytes,bytes-start),end=start+length-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(bytes)||!Number.isSafeInteger(chunkBytes)
    ||start<0||length<=0||length>4*1024*1024)
    throw failure('PINNED_RESPONSE_REJECTED');
  const response=await fetch(url,{headers:{Range:`bytes=${start}-${end}`},signal});
  if(response.status!==206||response.headers.get('content-range')!==`bytes ${start}-${end}/${bytes}`
    ||Number(response.headers.get('content-length'))!==length
    ||![null,'identity'].includes(response.headers.get('content-encoding'))){
    await response.body?.cancel().catch(()=>{});throw failure('PINNED_RESPONSE_REJECTED');
  }
  const reader=response.body?.getReader();if(!reader)throw failure('PINNED_RESPONSE_REJECTED');
  const buffer=Buffer.alloc(length);let offset=0;
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});
  try{
    signal?.throwIfAborted();
    while(true){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;
      if(offset+value.byteLength>length)throw failure('PINNED_INTEGRITY_REJECTED');
      buffer.set(value,offset);offset+=value.byteLength;}
    signal?.throwIfAborted();if(offset!==length)throw failure('PINNED_INTEGRITY_REJECTED');
    return buffer;
  }finally{signal?.removeEventListener('abort',cancel);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
