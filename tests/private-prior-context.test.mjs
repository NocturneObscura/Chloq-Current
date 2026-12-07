import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {frontend,planFor,task} from './fixtures/final-memory-harness.mjs';
test('private frontend carries genuine prior records without inventing a current history record',async()=>{
 const f=frontend({handler:async(url,body)=>({ok:true,json:async()=>url==='/api/orchestrate'
  ? {...planFor([task(1,[],'general',body.prompt)]),metadata:{private_mode:true,privacy_token:'a'.repeat(64)}}
  : {execution_status:'completed',output:'PUBLIC answer',model_used:'synthetic'}})});f.run('setConversationPrivacy(true)');await f.send('PUBLIC current');
 const worker=f.requests.find(r=>r.url==='/api/execute-task').body;assert.deepEqual(worker.conversationHistory,[]);assert.equal(worker.description,'PUBLIC current');
 const prior=f.history();await f.send('PUBLIC current');
 const followup=f.requests.filter(r=>r.url==='/api/execute-task')[1].body;assert.deepEqual(followup.conversationHistory,prior);assert.equal(followup.description,'PUBLIC current');
});
test('private standalone tools cannot discard real prior constraints or repeated prior requests',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'private-prior-'));
 const script=`import assert from 'node:assert/strict';import {executePrivateTask} from './backend/privateExecution.js';
 const base=globalThis.fetch,received=[];globalThis.fetch=async(url,options={})=>{if(String(url).endsWith('/v1/chat/completions'))received.push(JSON.parse(options.body).messages);return base(url,options);};
 const task={taskId:1,description:'Convert 250 cm to m',hub:'local',privateMode:true};
 const standalone=await executePrivateTask(task);assert.equal(standalone.execution_kind,'deterministic_tool');assert.match(standalone.output,/^2.5 m/);assert.equal(received.length,0);
 for(const history of [[{role:'user',content:'PUBLIC constraint: round upward to next integer'}],[{role:'user',content:task.description}]]){
  const r=await executePrivateTask({...task,conversationHistory:history});assert.equal(r.execution_status,'completed');assert.notEqual(r.execution_kind,'deterministic_tool');assert.equal(r.verification_verdict,'unverified');
  assert.deepEqual(received.at(-1).slice(1,-1),history);assert.equal(received.at(-1).at(-1).content,task.description);
 }
 const before=received.length;process.env.CHLOQ_GATEWAY_LOW_RAM='1';const blocked=await executePrivateTask({...task,conversationHistory:[{role:'user',content:'PUBLIC constraint'}]});assert.equal(blocked.execution_status,'unavailable');assert.equal(blocked.model_used,'none');assert.equal(received.length,before);
 console.log('PRIVATE_PRIOR_PRESERVED');`;
 try{const r=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_PRIVATE_FIXTURE:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''}});assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/PRIVATE_PRIOR_PRESERVED/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
