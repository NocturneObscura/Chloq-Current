import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {artifactDigest,validateResumeManifest,verifyResumeFile,readPinnedRange} from '../scripts/lib/resumable_artifact.mjs';
const data=Buffer.from('abcdefghij'),pin={revision:'public-pinned-fixture',bytes:10,sha256:artifactDigest(data)};
const state=(count=3)=>{const chunks=[];let offset=0;
  for(let n=0;n<count;n++){const buffer=data.subarray(offset,offset+4);
    chunks.push({start:offset,bytes:buffer.length,sha256:artifactDigest(buffer)});offset+=buffer.length;}
  return {version:1,...pin,chunkBytes:4,offset,chunks};};
test('resumption requires exact pinned identity, contiguous ranges and chunk boundaries',()=>{
  assert.equal(validateResumeManifest(state(),pin,4),10);
  for(const change of [{revision:'other'},{sha256:'f'.repeat(64)},{bytes:11},{offset:9},{chunkBytes:8},
    {chunks:[{start:1,bytes:4,sha256:artifactDigest(data.subarray(0,4))}]}])
    assert.throws(()=>validateResumeManifest({...state(),...change},pin,4));
});
test('corruption, untracked tails, symlinks and host safety stops reject resume without editing files',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-range-test-')),file=path.join(dir,'partial');
  try{
    fs.writeFileSync(file,data);assert.equal(verifyResumeFile(file,state(),pin,4).digest,pin.sha256);
    let checks=0;verifyResumeFile(file,state(),pin,4,{check:()=>checks++});assert.equal(checks,6);
    assert.throws(()=>verifyResumeFile(file,state(),pin,4,{check:()=>{throw Error('synthetic host stop');}}),/host stop/);
    fs.writeFileSync(file,Buffer.from('Abcdefghij'));assert.throws(()=>verifyResumeFile(file,state(),pin,4));
    fs.writeFileSync(file,Buffer.concat([data,Buffer.from('tail')]));assert.throws(()=>verifyResumeFile(file,state(),pin,4));
    assert.equal(fs.statSync(file).size,14);
    const link=path.join(dir,'link');fs.symlinkSync(file,link);assert.throws(()=>verifyResumeFile(link,state(),pin,4));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
const response=(buffer,headers={},status=206)=>new Response(buffer,{status,headers:{
  'content-range':'bytes 4-7/10','content-length':'4',...headers}});
test('range transfer requires exact206, exact extent/total/length and identity encoding',async()=>{
  const options={start:4,bytes:10,chunkBytes:4};
  const buffer=await readPinnedRange(async(url,request)=>{
    assert.equal(request.headers.Range,'bytes=4-7');return response(data.subarray(4,8));
  },'https://public-fixture.invalid',options);
  assert.deepEqual(buffer,data.subarray(4,8));
  for(const r of [response('efgh',{},200),response('efgh',{'content-range':'bytes 0-3/10'}),
    response('efgh',{'content-range':'bytes 4-7/11'}),response('efgh',{'content-length':'3'}),
    response('efgh',{'content-encoding':'gzip'})])
    await assert.rejects(readPinnedRange(async()=>r,'public',options));
});
test('short or oversized ranges are discarded rather than becoming confirmed resume data',async()=>{
  for(const buffer of ['efg','efghi'])await assert.rejects(readPinnedRange(async()=>response(buffer),
    'public',{start:4,bytes:10,chunkBytes:4}),{code:'PINNED_INTEGRITY_REJECTED'});
});
test('abort cancels even a stalled public stream, without awaiting an unbounded read',async()=>{
  const controller=new AbortController();let cancelled=false;
  const stream=new ReadableStream({cancel(){cancelled=true;}});
  const result=readPinnedRange(async()=>new Response(stream,{status:206,headers:{
    'content-range':'bytes 4-7/10','content-length':'4'}}),'public',
    {start:4,bytes:10,chunkBytes:4,signal:controller.signal});
  await new Promise(resolve=>setImmediate(resolve));controller.abort(Error('synthetic cancellation'));
  await assert.rejects(result,/synthetic cancellation/);assert.equal(cancelled,true);
});
test('controller is closed, keeps original weights untouched and gates inference-name promotion on full checksum',()=>{
  const source=fs.readFileSync(new URL('../scripts/download_qwen35_resume.mjs',import.meta.url),'utf8');
  assert.match(source,/completedChunks<8/);assert.match(source,/600000/);
  assert.match(source,/stored\(root\)\+remaining>5000000000/);
  assert.match(source,/verified\.digest!==pin\.sha256/);
  assert.ok(source.indexOf('verified.digest!==pin.sha256')<source.indexOf('fs.renameSync(partial,file)'));
  assert.doesNotMatch(source,/unlinkSync\(partial\)|truncateSync|generateLocalChat/);
  assert.match(source,/fullArtifactVerified:false/);
});
