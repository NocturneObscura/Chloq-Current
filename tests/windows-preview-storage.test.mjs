import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

async function app(flag,fn) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'chloq-preview-storage-'));
  const child=spawn(process.execPath,[fileURLToPath(new URL('../backend/server.js',import.meta.url))],{
    env:{...process.env,HOME:dir,USERPROFILE:dir,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
      CHLOQ_WINDOWS_SOFTWARE_PREVIEW:flag,CHLOQ_ARCHITECTURE_V2:'0',
      CHLOQ_KEYSTORE_DIR:path.join(dir,'keys'),CHLOQ_PROJECT_MEMORY_DIR:path.join(dir,'notes'),
      GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},
    stdio:['ignore','pipe','pipe']
  });
  const finished=once(child,'close');
  child.stderr.resume();
  try {
    const port=await new Promise((resolve,reject)=>{
      let out='';
      const timer=setTimeout(()=>reject(Error('App startup timed out')),5000);
      child.once('close',()=>{clearTimeout(timer);reject(Error('App exited before startup'));});
      child.stdout.setEncoding('utf8').on('data',chunk=>{
        out+=chunk;const match=/running at http:\/\/localhost:(\d+)/.exec(out);
        if(match){clearTimeout(timer);resolve(match[1]);}
      });
    });
    const request=async(route,body)=>{
      const response=await fetch('http://127.0.0.1:'+port+route,{
        signal:AbortSignal.timeout(4000),
        ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
      });
      return {status:response.status,data:await response.json()};
    };
    await fn(request,dir);
  }finally{
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await finished;await rm(dir,{recursive:true,force:true});
  }
}

test('disposable preview never acknowledges or creates save data', {timeout:18000},()=>app('1',async(request,dir)=>{
  const note={text:'Synthetic public note',approved:true,source:{label:'Fixture',reference:'fixture:note',excerpt:'Synthetic public note'}};
  const denied={status:503,data:{ok:false,error:'PREVIEW_STORAGE_DISABLED'}};
  assert.deepEqual(await request('/api/keys/add',{provider:'gemini',key:'INERT_CHLOQ_TEST_KEY'}),denied);
  assert.deepEqual(await request('/api/project-memory/save',{projectId:'fixture',enabled:true,privateMode:false,expectedRevision:null,note}),denied);
  assert.deepEqual(await request('/api/project-memory/catalog',{privateMode:false}),denied);
  assert.deepEqual(await request('/api/keys/list'),denied);
  assert.deepEqual(await readdir(dir),[]);
}));

test('the extra guard activates only on the exact disposable preview flag', {timeout:10000},()=>app('true',async(request)=>{
  const list=await request('/api/keys/list');
  assert.equal(list.status,200);
  assert.deepEqual(list.data.gemini,[]);
}));
