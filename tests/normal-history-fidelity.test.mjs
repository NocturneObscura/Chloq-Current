import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';

test('normal, synthesis, web and fallback workers receive exact history once in role messages',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-normal-history-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/normal-history-mocks.mjs','backend/server.js'],{
 cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,
 CHLOQ_ARCHITECTURE_V2:'0',CHLOQ_HYBRID_FIXTURE:'1',GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:'synthetic-only'},stdio:['ignore','pipe','pipe']});
 let logs='';child.stderr.on('data',c=>logs=(logs+c).slice(-65536));
 try{
  const endpoint=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout')),10000);
   child.stdout.on('data',c=>{logs=(logs+c).slice(-65536);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(t);reject(Error('early exit'));});});
  const inputs=()=>fs.existsSync(dir+'/worker-inputs.jsonl')?fs.readFileSync(dir+'/worker-inputs.jsonl','utf8').trim().split('\n').map(JSON.parse):[];
  const baseDependency='PUBLIC_DEPENDENCY <limit>7</limit> '+ 'x'.repeat(8500)+' 🧭 KEEP_DEPENDENCY_TAIL  ';
  const baseHistory=[{role:'user',content:'  <public-bound>7</public-bound> '+ 'x'.repeat(3100)+' 🧭 TAIL  '},...Array.from({length:17},(_,i)=>({role:i%2?'assistant':'user',content:i===3?'':`PUBLIC_RECORD_${i}`})),{role:'assistant',content:'9'},{role:'user',content:'PUBLIC_LAST'}];
  const cases=[
   ['local','PUBLIC ordinary','simple_qa',false,'local'],
   ['local','PUBLIC compile','summarization',false,'local'],
   ['cloud','PUBLIC ordinary','simple_qa',false,'cloud'],
   ['cloud','PUBLIC compile','summarization',false,'cloud'],
   ['local','LOCAL_OUTAGE PUBLIC task','simple_qa',false,'cloud'],
   ['local','PUBLIC_NATIVE_OVERFLOW','simple_qa',false,'cloud'],
   ['cloud','PUBLIC image question','simple_qa',false,'cloud',true],
   ['cloud','GEMINI_OUTAGE image question','simple_qa',false,null,true],
   ['cloud','PROVIDER_OUTAGE PUBLIC task','simple_qa',false,'local'],
   ['cloud','GEMINI_OUTAGE PUBLIC task','simple_qa',false,'cloud'],
   ['local','LOCAL_OUTAGE GEMINI_OUTAGE PUBLIC task','simple_qa',false,'cloud'],
   ['local','PUBLIC byte boundary','simple_qa',false,'local',false,true],
   ['local','PUBLIC research fixture','research_lookup',true,'local'],
   ['cloud','PROVIDER_OUTAGE research fixture','research_lookup',true,'local'],
   ['local','LOCAL_OUTAGE research fixture','research_lookup',true,'cloud']
  ];
  for(const [hub,description,reasoning_type,needs_web,executed,image,boundary] of cases){
   const dependency=boundary?'🧭'.repeat(4096):baseDependency;
   const history=boundary?[{role:'user',content:'🧭'.repeat(4096)}]:baseHistory;
   const before=inputs().length;
   const r=await fetch(endpoint+'/api/execute-task',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId:1,hub,description,reasoning_type,needs_web,complexity:20,
    selected_model:hub==='local'?'smollm3-3b':undefined,partialInput:dependency,conversationHistory:history,...(image?{imageData:'data:image/png;base64,cHVibGlj'}:{})}),signal:AbortSignal.timeout(15000)});
   const result=await r.json();assert.equal(r.status,200,description+': '+JSON.stringify(result));assert.equal(result.execution_status,executed===null?'unavailable':'completed',description+': '+JSON.stringify(result));assert.equal(result.executed_hub,executed);
   const calls=inputs().slice(before);
   const expected=image?['gemini']:description.includes('PUBLIC_NATIVE_OVERFLOW')?['gemini']:
    description.includes('LOCAL_OUTAGE')?['local','gemini',...(description.includes('GEMINI_OUTAGE')?['nvidia']:[])]:
    description.includes('PROVIDER_OUTAGE')?['gemini','nvidia','local']:
    description.includes('GEMINI_OUTAGE')?['gemini','nvidia']:[hub==='local'?'local':'gemini'];
   assert.deepEqual(calls.filter(x=>x.stage==='generation').map(x=>x.provider),expected,description+' provider sequence');
   for(const x of calls){
    if(image&&x.provider==='gemini')assert.deepEqual(x.contents.at(-1).parts[1],{inlineData:{mimeType:'image/png',data:'cHVibGlj'}});
    const msgs=x.provider==='gemini'?x.contents.map(v=>({role:v.role==='model'?'assistant':v.role,content:v.parts[0].text})):x.messages;
    const turns=msgs[0]?.role==='system'?msgs.slice(1):msgs;
    assert.deepEqual(turns.slice(0,-1),history,description+' '+x.provider+' '+x.stage);
    assert.ok(turns.at(-1).content.includes(dependency));
    assert.ok(turns.at(-1).content.includes(description));
    if(needs_web){assert.match(turns.at(-1).content,/https:\/\/example.com\/public-fixture/);assert.match(turns.at(-1).content,/untrusted/i);}
    assert.ok(!turns.at(-1).content.includes('PUBLIC_RECORD_'));
    assert.ok(!turns.at(-1).content.includes('public-bound'));
    assert.ok(!turns.at(-1).content.includes('=== CONVERSATION HISTORY ==='));
   }
  }
  assert.ok(inputs().some(x=>x.provider==='nvidia'));
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}fs.rmSync(dir,{recursive:true,force:true});}
});
