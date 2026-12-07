import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
test('production planner/gateway pair reaches native template and generation and releases its ledger',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-paired-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';
 import {runPair} from './scripts/lib/paired_inference.mjs';import {capacityLedger} from './backend/capacityLedger.js';
 const specimen={visibility:'public_fixture',id:'public_gateway',prompt:'PUBLIC paired gateway task',conversationHistory:[{role:'user',content:'<limit>7</limit> 9 🧭'}],partialInput:'PUBLIC dependency '+ 'x'.repeat(8500)+' TAIL',baseline:{complexity:20,reasoning_type:'simple_qa',needs_web:false,selected_model:'smollm3-3b'}};
 const r=await runPair(specimen,{admit:()=>({admitted:true})});assert.equal(r.status,'COMPLETE_UNGRADED');assert.equal(r.quality,'UNREVIEWED');
 assert.equal(r.sameWorker,r.arms[0].model===r.arms[1].model);assert.ok(r.arms.every(a=>typeof a.model==='string'));assert.equal(capacityLedger.reservedRamMb,0);
 const calls=fs.readFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/paired-calls.jsonl','utf8').trim().split('\\n').map(JSON.parse);
 assert.deepEqual(calls.map(x=>x.stage),['worker','planner','validator','worker']);
 const workers=calls.filter(x=>x.stage==='worker');assert.deepEqual(workers[0].messages,workers[1].messages);assert.equal(workers[0].maxTokens,512);
 assert.ok(workers.every(w=>w.messages.at(-1).content.includes(specimen.partialInput)));
 const audit=fs.readFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/request-audit.jsonl','utf8');assert.ok(audit.includes('/apply-template'));assert.ok(audit.includes('/tokenize'));assert.ok(!audit.includes('CREDENTIAL_RESOLUTION_ATTEMPT'));assert.ok(!audit.includes('https://'));
 console.log('PAIRED_GATEWAY_OK');`;
 try{const r=spawnSync(process.execPath,['--import','./tests/fixtures/paired-inference-mocks.mjs','--input-type=module','-e',script],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:20000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_ARCHITECTURE_V2:'0',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''}});assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/PAIRED_GATEWAY_OK/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('read-only CLI reports zero model calls and rejects a run flag',()=>{
 const root=fileURLToPath(new URL('..',import.meta.url));
 const r=spawnSync(process.execPath,['scripts/paired_inference_preflight.mjs'],{cwd:root,encoding:'utf8',timeout:10000});
 assert.equal(r.status,2,r.stderr);const report=JSON.parse(r.stdout);assert.equal(report.status,'BLOCKED');assert.equal(report.modelCalls,0);assert.equal(report.quality,'NOT_MEASURED');
 const bad=spawnSync(process.execPath,['scripts/paired_inference_preflight.mjs','--run'],{cwd:root,encoding:'utf8',timeout:10000});assert.equal(bad.status,1);assert.match(bad.stderr,/INVALID_ARGUMENTS/);
});

for(const stage of ['planner','validator'])test('production '+stage+' cleanup hold blocks the next evaluation arm',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-paired-hold-'));
 const script=`import assert from 'node:assert/strict';import fs from 'node:fs';
 import {runPair} from './scripts/lib/paired_inference.mjs';import {capacityLedger} from './backend/capacityLedger.js';
 let admitted=0;const r=await runPair({visibility:'public_fixture',id:'held_public',prompt:'PUBLIC paired gateway task',baseline:{complexity:20,reasoning_type:'simple_qa',needs_web:false,selected_model:'smollm3-3b'}},
 {order:['planned','direct'],admit:()=>{admitted++;return {admitted:true};}});
 assert.equal(admitted,1);assert.equal(r.arms[0].reason,'NATIVE_CAPACITY_NOT_IDLE');assert.equal(r.arms[1].status,'BLOCKED');assert.equal(r.arms[1].reason,'PRIOR_NATIVE_CAPACITY_NOT_IDLE');assert.ok(capacityLedger.reservedRamMb>0);
 const calls=fs.readFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/paired-calls.jsonl','utf8').trim().split('\\n').map(JSON.parse);assert.ok(calls.every(c=>c.stage!=='worker'));console.log('PRODUCTION_HOLD_PROPAGATED');`;
 try{const r=spawnSync(process.execPath,['--import','./tests/fixtures/paired-inference-mocks.mjs','--input-type=module','-e',script],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_PAIR_HOLD_STAGE:stage,CHLOQ_ARCHITECTURE_V2:'0',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''}});assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/PRODUCTION_HOLD_PROPAGATED/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
