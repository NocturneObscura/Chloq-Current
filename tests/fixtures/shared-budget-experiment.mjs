// Frozen primary matrix. Runs identical HTTP task scripts on baseline/candidate.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const [root,mode,out]=process.argv.slice(2);
if(!root||!['baseline','candidate'].includes(mode)||!out)throw Error('repo baseline|candidate output.json');
const results=[];
const clock=()=>performance.timeOrigin+performance.now();
for(let repetition=1;repetition<=3;repetition++)for(const arm of ['positive','boundary','fallback','queue']){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-budget-matrix-'));
 const child=spawn(process.execPath,['--import','./tests/fixtures/shared-budget-mocks.mjs','backend/server.js'],{
  cwd:root,env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,
   CHLOQ_REQUEST_BUDGET_MS:'600',CHLOQ_BUDGET_ARM:arm,GEMINI_API_KEY:'synthetic-only',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let row;let logs='';const collect=c=>{logs=(logs+c).slice(-131072);};child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error('startup timeout '+logs)),10000);
   child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});
   child.once('exit',()=>{clearTimeout(t);reject(Error('startup exit '+logs));});
  });
  const events=()=>{const p=path.join(dir,'budget-events.jsonl');return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const responses=[];
  const post=async(route,payload)=>{
   const sent=clock(),response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
   const data=await response.json();responses.push({route,sent,received:clock(),status:response.status,execution:data.execution_status??null});return {status:response.status,data};
  };
  const start=clock();
  const plan=await post('orchestrate',{prompt:'PUBLIC_BUDGET_PLAN',metrics:{cpu_usage_percent:0,cpu_temp_celsius:45,ram_available_mb:500,ram_free_mb:500,ram_total_mb:8192,battery_percent:100,is_plugged_in:true}});
  if(plan.status!==200)throw Error('planning control failed '+JSON.stringify(responses));
  const interaction=plan.data.metadata?.interaction??{handle:'a'.repeat(64),scope:'b'.repeat(64)};
  if(mode==='candidate'&&!plan.data.metadata?.interaction)throw Error('candidate omitted shared authority');
  const task=id=>({taskId:id,hub:'cloud',description:'PUBLIC_BUDGET_TASK_'+id,complexity:20,reasoning_type:'extraction',needs_web:false,interaction});
  if(arm==='queue'){
   const hold=post('execute-task',{taskId:9,hub:'local',description:'PUBLIC_HOLD',complexity:20,reasoning_type:'extraction',needs_web:false,selected_model:'smollm3-3b'});
   const limit=clock()+3000;while(!events().some(x=>x.type==='DISPATCH'&&x.phase==='hold')){
    if(clock()>limit)throw Error('hold failed to start');await new Promise(r=>setTimeout(r,2));
   }
   await post('execute-task',{...task(1),hub:'local',selected_model:'smollm3-3b'});await hold;
  }else{
   const first=await post('execute-task',task(1));
   if(first.status===200&&first.data.execution_status==='completed')await post('execute-task',{...task(2),partialInput:first.data.output});
  }
  // Record the cleanup tail and late activity, not merely HTTP response latency.
  await new Promise(r=>setTimeout(r,100));
  const ev=events();
  row={mode,arm,repetition,start,end:clock(),responses,events:ev,scope:'real HTTP; synthetic transport/hardware; excludes browser200ms delay; remote cloud quiescence not measured'};
  const admits=ev.filter(x=>x.type==='HTTP_ADMIT'&&x.path==='/api/orchestrate');
  const expires=admits[0]?.at+600;
  row.estimatedServerExpiry=expires;
  row.postExpiryDispatches=ev.filter(x=>x.type==='DISPATCH'&&x.at>=expires+2);
  row.lastSyntheticActivity=ev.filter(x=>['DISPATCH','SYNTHETIC_QUIESCENT','SYNTHETIC_NATIVE_EXIT'].includes(x.type)).at(-1)?.at??null;
  const completed=responses.length===3&&responses.every(x=>x.status===200)&&responses.slice(1).every(x=>x.execution==='completed');
  row.expiryAlignmentUncertaintyMs=2;
  row.accepted=mode==='baseline'?completed:row.postExpiryDispatches.length===0&&(arm!=='positive'||completed);
  results.push(row);fs.writeFileSync(out,JSON.stringify(results,null,2)+'\n');
 }catch(error){results.push({mode,arm,repetition,error:error.message,logs});fs.writeFileSync(out,JSON.stringify(results,null,2)+'\n');throw error;}
 finally{
  if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error('owned fixture shutdown timeout')),10000);child.once('exit',()=>{clearTimeout(t);resolve();});});}
  if(row){
   const p=path.join(dir,'budget-events.jsonl');row.cleanupEvents=fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
   row.fixtureShutdownConfirmed=true;row.cleanupEnd=clock();fs.writeFileSync(out,JSON.stringify(results,null,2)+'\n');
  }
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
if(results.some(r=>!r.accepted))process.exitCode=1;
console.log(JSON.stringify(results.map(({mode,arm,repetition,accepted,responses,postExpiryDispatches})=>({mode,arm,repetition,accepted,statuses:responses.map(r=>r.status),postExpiryDispatches:postExpiryDispatches.length}))));
