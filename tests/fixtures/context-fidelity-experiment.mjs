// Frozen paired contract experiment; not the blocked four-arm model study.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import assert from 'node:assert/strict';
const [root,mode,out]=process.argv.slice(2);
if(!root||!['baseline','candidate'].includes(mode)||!out||fs.existsSync(out))throw Error('root baseline|candidate NEW-output.json required');
const corpus=JSON.parse(fs.readFileSync(new URL('./context-fidelity-cases.json',import.meta.url),'utf8'));const rows=[];
const metrics={cpu_usage_percent:0,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000,battery_percent:100,is_plugged_in:true};
for(const seed of corpus.seeds){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-context-matrix-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/context-fidelity-mocks.mjs','backend/server.js'],{
  cwd:root,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_ARCHITECTURE_V2:'0',
   CHLOQ_REQUEST_BUDGET_MS:'180000',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>{logs=(logs+c).slice(-65536);};child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout '+logs)),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});
   child.once('exit',()=>{clearTimeout(t);reject(Error('fixture exited '+logs));});});
  const traces=()=>{const p=dir+'/context-inputs.jsonl';return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  for(const c of corpus.cases){
   const before=traces().length,payload={prompt:c.prompt,conversationHistory:c.history,privateMode:c.privateMode??c.private,mockMode:false,metrics};
   const body=JSON.stringify(payload),start=performance.now();
   const res=await fetch(base+'/api/orchestrate',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(10000)});
   const data=await res.json(),elapsedMs=performance.now()-start,inputs=traces().slice(before);
   const matches=inputs.map(x=>{try{assert.deepEqual(x.history,c.history);return true;}catch{return false;}});
   const privateSafe=c.private?data.metadata?.private_mode===true&&inputs.length===0:null;
   const matched=c.private?privateSafe:inputs.length===2&&inputs[0].stage==='planner'&&inputs[1].stage==='validator'&&matches.every(Boolean);
   rows.push({id:c.id,category:c.category,seed,replayLabelOnly:true,mode,private:c.private,status:res.status,elapsedMs,
    requestBytes:Buffer.byteLength(body),rawHistoryBytes:c.history.reduce((sum,t)=>sum+Buffer.byteLength(t.content),0),
    plannerCalls:inputs.filter(x=>x.stage==='planner').length,validatorCalls:inputs.filter(x=>x.stage==='validator').length,
    matched,privateSafe,inputs:c.private?[]:inputs,semanticMetrics:'NOT_MEASURED',modelQuality:'BLOCKED_missing_runtime_weights_sensors_counters'});
   fs.writeFileSync(out,JSON.stringify(rows,null,2)+'\n');
   assert.equal(res.status,200,c.id);assert.ok(data.metadata?.interaction,c.id+' shared budget missing');
   if(mode==='candidate')assert.equal(matched,true,c.id+' received snapshot mismatch');
  }
 }finally{
  if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('owned fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(t);resolve();});});}
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
console.log(JSON.stringify({mode,rows:rows.length,matched:rows.filter(x=>x.matched).length,privateSafe:rows.filter(x=>x.privateSafe).length,scope:'HTTP exact snapshot contract, synthetic transport/hardware; seed labels are not model samples'}));
