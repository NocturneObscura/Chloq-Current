import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const invalidCases=[[null,400],[{},400],[[{role:'system',content:'PUBLIC'}],400],[[{role:'user',content:'PUBLIC',extra:1}],400],
 [[{role:'user',content:3}],400],[Array.from({length:21},()=>({role:'user',content:''})),413],
 [[{role:'user',content:'x'.repeat(16385)}],413],[[{role:'user',content:'🧭'.repeat(4097)}],413]];

test('execution HTTP rejects invalid history before transport or claiming a private task',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-worker-history-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','backend/server.js'],{cwd:root,
 env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_PRIVATE_FIXTURE:'1',
 CHLOQ_ARCHITECTURE_V2:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';child.stderr.on('data',c=>logs+=c);
 try{
  const endpoint=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('startup timeout')),10000);
   child.stdout.on('data',c=>{logs+=c;const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});
   child.once('exit',()=>{clearTimeout(timer);reject(Error('early server exit'));});});
  const post=async(route,payload)=>{const r=await fetch(endpoint+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});return {status:r.status,data:await r.json()};};
  const audit=()=>fs.existsSync(dir+'/request-audit.jsonl')?fs.readFileSync(dir+'/request-audit.jsonl','utf8'):'';
  const task={taskId:1,description:'PUBLIC exact history',hub:'local'};
  for(const privateMode of [false,true])for(const [conversationHistory,status] of invalidCases){
   const before=audit(),r=await post('execute-task',{...task,privateMode,conversationHistory});
   assert.equal(r.status,status);assert.equal(r.data.error,status===400?'INVALID_CONVERSATION_HISTORY':'CONVERSATION_HISTORY_LIMIT');assert.equal(audit(),before);
  }
  for(const privateMode of [false,true])for(const [partialInput,status,code] of [[{},400,'INVALID_DEPENDENCY_CONTEXT'],['🧭'.repeat(4096)+'a',413,'DEPENDENCY_CONTEXT_LIMIT']]){
   const before=audit(),r=await post('execute-task',{...task,privateMode,partialInput});assert.equal(r.status,status);assert.equal(r.data.error,code);assert.equal(audit(),before);
  }
  const plan=await post('orchestrate',{prompt:'PUBLIC exact history',privateMode:true,conversationHistory:[{role:'user',content:'9'}]});assert.equal(plan.status,200);
  const issued=plan.data.decomposition.tasks[0];
  const identity={...task,description:issued.description,hub:issued.hub,needs_web:issued.needs_web,reasoning_type:issued.reasoning_type??'unknown',hub_hint:issued.hub_hint,
    complexity:Number.isFinite(issued.original_complexity)?issued.original_complexity:null,selected_model:issued.selected_model||undefined,allow9B:issued.allow9B===true,
    privateMode:true,privacyToken:plan.data.metadata.privacy_token,interaction:plan.data.metadata.interaction};
  assert.ok(identity.interaction);assert.equal((await post('execute-task',{...identity,conversationHistory:null})).status,400);
  const retry=await post('execute-task',{...identity,conversationHistory:[{role:'user',content:'9'}]});
  assert.equal(retry.status,200);assert.equal(retry.data.execution_status,'completed');
  assert.ok(!audit().includes('CREDENTIAL_RESOLUTION_ATTEMPT'));assert.ok(!audit().includes('OUTCOME_LOG_ATTEMPT'));
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});}
});

test('private model history stays exact at template and generation; native overflow refuses intact input',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-private-history-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';
 import {executePrivateTask} from './backend/privateExecution.js';import {capacityLedger} from './backend/capacityLedger.js';
 import {isPrivateExecution} from './backend/privacyBoundary.js';
 const base=globalThis.fetch,captured=[];let overflow=false,calls=0,tokenizations=0;
 globalThis.fetch=async(url,options={})=>{calls++;assert.equal(isPrivateExecution(),true);
  if(String(url).endsWith('/apply-template')||String(url).endsWith('/v1/chat/completions'))captured.push({url:String(url),messages:JSON.parse(options.body).messages});
  if(String(url).endsWith('/tokenize')){tokenizations++;if(overflow)return new Response(JSON.stringify({tokens:Array(10000).fill(1)}));}
  return base(url,options);};
 const dependency='PUBLIC_DEPENDENCY '+ 'x'.repeat(8500)+' 🧭 KEEP_TAIL  ';
 const task={taskId:1,description:'PUBLIC exact current task',hub:'local',privateMode:true,partialInput:dependency};
 for(const [history,status] of ${JSON.stringify(invalidCases)}){const count=calls;await assert.rejects(executePrivateTask({...task,conversationHistory:history}),e=>e.status===status);assert.equal(calls,count);}
 await assert.rejects(executePrivateTask({...task,conversationHistory:Array(1)}),e=>e.status===400);
 const examples=[
 [{role:'user',content:'  <limit>4</limit> '+ 'x'.repeat(2100)+' 🧭 TAIL  '},{role:'assistant',content:'9'},{role:'user',content:'same'},{role:'user',content:'same'}],
 Array.from({length:20},(_,i)=>({role:i%2?'assistant':'user',content:i?'9':''})),
 [{role:'user',content:'🧭'.repeat(4096)}]
 ];
 for(const history of examples){captured.length=0;const result=await executePrivateTask({...task,conversationHistory:history});
  assert.equal(result.execution_status,'completed');assert.deepEqual(captured.map(x=>new URL(x.url).pathname),['/apply-template','/v1/chat/completions']);
  for(const x of captured){assert.deepEqual(x.messages.slice(1,-1),history);assert.deepEqual(x.messages.at(-1),{role:'user',content:'Prior local task context:\\n'+dependency+'\\n\\n'+task.description});}}
 overflow=true;captured.length=0;tokenizations=0;const result=await executePrivateTask({...task,conversationHistory:examples[0]});
 assert.equal(result.execution_status,'unavailable');assert.equal(tokenizations,1);assert.equal(captured.length,1);assert.ok(captured[0].url.endsWith('/apply-template'));
 assert.deepEqual(captured[0].messages.slice(1,-1),examples[0]);assert.equal(capacityLedger.reservedRamMb,0);
 const audit=fs.readFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/request-audit.jsonl','utf8');
 assert.ok(!audit.includes('CREDENTIAL_RESOLUTION_ATTEMPT'));assert.ok(!audit.includes('OUTCOME_LOG_ATTEMPT'));
 console.log('EXACT_PRIVATE_HISTORY_AND_NATIVE_REFUSAL_OK');`;
 try{const result=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{
  cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_PRIVATE_FIXTURE:'1',CHLOQ_ARCHITECTURE_V2:'0',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''}});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/EXACT_PRIVATE_HISTORY_AND_NATIVE_REFUSAL_OK/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
