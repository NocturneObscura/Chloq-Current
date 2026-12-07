import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
test('oversized declared and chunked public bodies fail closed without killing server',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-body-limit-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:directory},
    stdio:['ignore','pipe','pipe']});
  let output='';child.stderr.on('data',data=>{output+=data;});
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('startup timeout')),10000);
      child.stdout.on('data',data=>{output+=data;const match=output.match(/localhost:(\d+)/);if(match){clearTimeout(timer);resolve(Number(match[1]));}});
      child.once('exit',code=>{clearTimeout(timer);reject(new Error(`startup exit ${code}`));});
    });
    const declared=await fetch(`http://127.0.0.1:${port}/api/orchestrate`,{method:'POST',body:'x'.repeat(1024*1024+1),signal:AbortSignal.timeout(5000)});
    assert.equal(declared.status,413);
    const result=await new Promise(resolve=>{
      const req=http.request({hostname:'127.0.0.1',port,path:'/api/orchestrate',method:'POST',headers:{'Transfer-Encoding':'chunked'}},res=>{
        res.resume();res.on('end',()=>resolve(res.statusCode));
      });
      req.on('error',error=>resolve(error.code));req.setTimeout(5000,()=>req.destroy(new Error('timeout')));
      req.end('x'.repeat(1024*1024+1));
    });
    assert.ok(result===413||result==='ECONNRESET',String(result));
    const healthy=await fetch(`http://127.0.0.1:${port}/`,{signal:AbortSignal.timeout(5000)});
    assert.equal(healthy.status,200);assert.equal(child.exitCode,null);
    assert.ok(!output.includes('ERR_HTTP_HEADERS_SENT'));
  }finally{
    if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
