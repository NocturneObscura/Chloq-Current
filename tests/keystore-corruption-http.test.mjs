import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
for(const readFault of [false,true])test('credential HTTP refuses with nonsensitive503 and never resets files: '+(readFault?'filesystem error with misleading path':'corrupt JSON'),async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-key-http-')),dir=path.join(root,'PUBLIC_PATH master.key is invalid');fs.mkdirSync(dir);
 const file=path.join(dir,'keys.enc'),bytes='PUBLIC_CORRUPT_SENTINEL';fs.writeFileSync(file,bytes);
 const args=['--import','./tests/fixtures/provider-mocks.mjs'];
 if(readFault){
  const preload=path.join(root,'public-read-fault.mjs');
  fs.writeFileSync(preload,`import fs from 'node:fs';const read=fs.readFileSync;fs.readFileSync=function(file,...args){if(String(file)===${JSON.stringify(file)})throw Object.assign(Error('EIO: read '+String(file)),{code:'EIO'});return read.call(this,file,...args);};`);
  args.push('--import',preload);
 }
 args.push('backend/server.js');
 const child=spawn(process.execPath,args,{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_ARCHITECTURE_V2:'0',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';child.stderr.on('data',c=>logs=(logs+c).slice(-65536));
 try{
  const base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout')),10000);child.stdout.on('data',c=>{logs=(logs+c).slice(-65536);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(t);reject(Error('server exited'));});});
  for(const [route,payload] of [['list',null],['add',{provider:'gemini',key:'PUBLIC_FAKE_NEW'}],['remove',{provider:'gemini',index:0,expectedRevision:'0'.repeat(64)}]]){
   const r=await fetch(base+'/api/keys/'+route,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)}:{signal:AbortSignal.timeout(5000)});
   assert.equal(r.status,503);const data=await r.json();assert.match(data.error,/Credential store is unreadable/);assert.ok(!JSON.stringify(data).includes('PUBLIC_CORRUPT_SENTINEL'));assert.ok(!JSON.stringify(data).includes(dir));assert.equal(fs.readFileSync(file,'utf8'),bytes);
  }
  assert.equal(fs.existsSync(path.join(dir,'master.key')),false);assert.deepEqual(fs.readdirSync(dir),['keys.enc']);assert.ok(!logs.includes(bytes));
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}fs.rmSync(root,{recursive:true,force:true});}
});
