import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runtimeMappingVerdict,readScopedRuntimeMappings,readBoundedScopedFile} from '../scripts/lib/runtime_mappings.mjs';
const directory='/fixed/pinned',expected={llama:'100','libggml-cpu-x64.so':'200'};
const line=(inode,file)=>`a000-b000 r-xp 00000000 08:01 ${inode} ${file}`;
test('mapped runtime and CPU library require pinned inode and allowed mount paths',()=>{
  const text=line('100','/runtime/llama')+'\n'+line('200','/runtime/libggml-cpu-x64.so');
  assert.equal(runtimeMappingVerdict(text,expected,directory).status,'verified');
  assert.equal(runtimeMappingVerdict(line('100','/runtime/llama'),expected,directory).status,'pending');
  for(const bad of [text.replace('200','201'),text.replace('/runtime/libggml','/elsewhere/libggml'),
    text+'\n'+line('400','/runtime/libllama-unexpected.so'),text+' (deleted)'])
    assert.equal(runtimeMappingVerdict(bad,expected,directory).status,'mismatch');
  assert.equal(runtimeMappingVerdict(line('100','/fixed/pinned/llama')+'\n'+line('200','/fixed/pinned/libggml-cpu-x64.so'),expected,directory).status,'verified');
});
test('malformed or unavailable maps fail closed and arbitrary cgroups are never inspected',()=>{
  for(const text of [null,'','malformed','x'.repeat(262145)])
    assert.equal(runtimeMappingVerdict(text,expected,directory).status,'unavailable');
  for(const group of ['/','/other.service','/../chloq-rd9b-123.service'])
    assert.throws(()=>readScopedRuntimeMappings(group,'chloq-rd9b-123.service',directory),/Invalid owned/);
});
test('bounded scoped reader continues across short proc-style reads and rejects over-limit tails',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-maps-read-test-'));
  const file=path.join(directory,'fixture');fs.writeFileSync(file,'public fixture');
  const text='first mapping\nsecond mapping\n',bytes=Buffer.from(text);let cursor=0;
  const read=(fd,buffer,offset,length)=>{
    const count=Math.min(4,length,bytes.length-cursor);
    bytes.copy(buffer,offset,cursor,cursor+count);cursor+=count;return count;
  };
  try{
    assert.equal(readBoundedScopedFile(file,{read,limit:40}),text);
    cursor=0;assert.throws(()=>readBoundedScopedFile(file,{read,limit:10}),/size limit/);
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
