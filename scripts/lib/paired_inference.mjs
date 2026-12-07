// Trusted local experiment API. No receipt/JSON grants execution authority.
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';
import {orchestrate} from '../../backend/executionOrchestrator.js';
import {invokeModel,localWorkerModel} from '../../backend/modelInvocation.js';
import {validateConversationHistory,validateDependencyContext} from '../../backend/conversationContext.js';
import {hasPrivateMarker,isPrivateExecution} from '../../backend/privacyBoundary.js';
import {isProjectMemoryExecution} from '../../backend/projectMemoryContext.js';
import {taskNeedsWebSearch} from '../../backend/webSearch.js';
import {requestCancellation,assertRequestBudget} from '../../backend/requestCancellation.js';
import {capacityLedger} from '../../backend/capacityLedger.js';
import {runtimeCompletion} from '../../backend/runtimeCompletion.js';
import {runtimeTimings} from '../../backend/runtimeTimings.js';
const fail=code=>{throw Object.assign(new Error(code),{code});};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exactKeys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
function snapshot(value){
 if(!exactKeys(value,['visibility','id','prompt','conversationHistory','partialInput','baseline'])||value.visibility!=='public_fixture'
  ||typeof value.id!=='string'||!/^[a-z][a-z0-9_]{0,47}$/.test(value.id)||typeof value.prompt!=='string'||!value.prompt.trim()
  ||Buffer.byteLength(value.prompt)>4096||!exactKeys(value.baseline,['complexity','reasoning_type','needs_web','selected_model']))fail('INVALID_PUBLIC_EVALUATION_CASE');
 const history=validateConversationHistory(value.conversationHistory),partial=validateDependencyContext(value.partialInput);
 if(isPrivateExecution()||isProjectMemoryExecution()||[value.prompt,partial,...history.map(h=>h.content)].some(hasPrivateMarker))fail('PRIVATE_EVALUATION_FORBIDDEN');
 const baseline={...value.baseline,description:value.prompt};
 if(baseline.needs_web!==false||taskNeedsWebSearch(baseline))fail('WEB_EVALUATION_UNSUPPORTED');
 const model=localWorkerModel(baseline); // Metadata policy only; no native dispatch.
 return {id:value.id,prompt:value.prompt,history,partial,baseline:{...baseline,selected_model:model}};
}
export async function runPair(value,{admit=async()=>({admitted:false,reason:'OPERATIONAL_QUALIFICATION_REQUIRED'}),
 plan=orchestrate,generate=invokeModel,signal,order=['direct','planned'],timeoutMs=180000}={}){
 const c=snapshot(value);
 if(typeof admit!=='function')fail('ADMISSION_CALLBACK_REQUIRED');
 if(!Array.isArray(order)||order.length!==2||new Set(order).size!==2||!order.every(a=>['direct','planned'].includes(a)))fail('INVALID_ARM_ORDER');
 order=[...order];
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)fail('INVALID_EVALUATION_BUDGET');
 signal?.throwIfAborted();
 const messages=[{role:'system',content:'You are a helpful assistant. Answer the task directly and concisely. No preamble, no fluff.'},
 ...c.history,{role:'user',content:[c.partial?`Context from previous tasks:\n${c.partial}`:'',`Task: ${c.prompt}`].filter(Boolean).join('\n\n')}];
 const arms=[];let halted=null;
 const requireIdle=()=>{if(capacityLedger.reservedRamMb>0)fail('NATIVE_CAPACITY_NOT_IDLE');};
 for(const arm of order){
  const started=performance.now(),req=new EventEmitter(),res=new EventEmitter();
  const ownedSignal=requestCancellation(req,res,{timeoutMs});
  const abort=()=>req.emit('aborted');signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  const row={arm,attempted:false,status:'BLOCKED',output:null,model:null,wallMs:null,planningMs:0,inferenceMs:null,
   messagesSha256:hash(messages),inputBytes:Buffer.byteLength(JSON.stringify(messages)),timings:null,completion:null,quality:'UNREVIEWED'};
  try{
   assertRequestBudget(ownedSignal);
   if(halted){row.reason=halted;continue;}
   requireIdle();
   // Trusted callback must actively observe admission; a saved report is insufficient.
   const admission=await admit({arm,signal:ownedSignal});assertRequestBudget(ownedSignal);
   if(admission?.admitted!==true){row.reason='ADMISSION_REFUSED';continue;}
   requireIdle();row.attempted=true;let task={...c.baseline};
   if(arm==='planned'){
    const start=performance.now();const p=await plan(c.prompt,{mockMode:false,conversationHistory:c.history.map(h=>({...h})),signal:ownedSignal});
    row.planningMs=performance.now()-start;assertRequestBudget(ownedSignal);requireIdle();
    const tasks=p?.decomposition?.tasks,t=tasks?.[0];
    if(!Array.isArray(tasks)||tasks.length!==1||!t||t.description!==c.prompt||t.hub!=='local'||t.needs_web!==false
     ||t.allow9B===true||!Array.isArray(t.depends_on)||t.depends_on.length||typeof t.selected_model!=='string'||t.selected_model.startsWith('local:')||taskNeedsWebSearch(t)){
     row.status='UNSUPPORTED';row.reason='NON_INTACT_LOCAL_PLAN';continue;
    }
    task={description:t.description,complexity:t.original_complexity,reasoning_type:t.reasoning_type,needs_web:false,
     selected_model:t.selected_model,hub_hint:t.hub_hint,allow9B:t.allow9B===true};
   }
   row.model=localWorkerModel(task);assertRequestBudget(ownedSignal);requireIdle();
   const inferenceStart=performance.now();
   const result=await generate({provider:'local',purpose:'worker',task,model:row.model,messages:messages.map(m=>({...m})),
    maxTokens:512,temperature:0.5,returnMetadata:true,requirePrivateRuntime:true,signal:ownedSignal,timeoutMs});
   row.inferenceMs=performance.now()-inferenceStart;assertRequestBudget(ownedSignal);
   row.completion=runtimeCompletion({choices:[{finish_reason:result?.completion?.finishReason}]});
   row.timings=runtimeTimings({timings:result?.timings});
   if(typeof result?.content!=='string'||!result.content.trim()||row.completion.finishReason!=='stop'){
    row.status='INCOMPLETE';row.reason='NO_CONFIRMED_FINAL_OUTPUT';continue;
   }
   row.status='COMPLETED';row.output=result.content;
  }catch(error){
   row.status=ownedSignal.aborted?'CANCELLED':'FAILED';row.reason=ownedSignal.aborted?'ARM_CANCELLED_OR_EXPIRED':'LOCAL_EXECUTION_FAILED';
   if(error?.code==='LOCAL_RUNTIME_CLEANUP_UNCONFIRMED'){halted='PRIOR_RUNTIME_CLEANUP_UNCONFIRMED';row.reason=error.code;}
   if(error?.code==='NATIVE_CAPACITY_NOT_IDLE'){halted='PRIOR_NATIVE_CAPACITY_NOT_IDLE';row.reason=error.code;}
  }finally{
   row.wallMs=performance.now()-started;arms.push(row);res.writableEnded=true;res.emit('finish');signal?.removeEventListener('abort',abort);
  }
 }
 const attempted=arms.filter(a=>a.attempted).length,complete=arms.every(a=>a.status==='COMPLETED');
 return {schemaVersion:1,caseId:c.id,caseSha256:hash(c),status:complete?'COMPLETE_UNGRADED':arms.some(a=>a.status!=='BLOCKED')?'INCOMPLETE':'BLOCKED',
  quality:complete?'UNREVIEWED':'NOT_MEASURED',attemptedArms:attempted,arms,sameWorker:complete&&arms[0].model===arms[1].model,
  protocol:{scope:'intact_single_local_task_only',order:[...order],armTimeoutMs:timeoutMs,finalOutputCap:512,temperature:0.5,
   seedControl:'DEFAULT_UNCONTROLLED',totalTokenBudgetMatched:false,qualityAcceptanceMeasured:false,
   note:'Planner/validator cost included in planned wall time; runtime gates/ledger remain in production gateway. Warm state/order and CPU contention can confound differences.'}};
}
