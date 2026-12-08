import {performance} from 'node:perf_hooks';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const offline = Object.freeze({web:false, cloud:false});
const definitionMarker = 'experimental_intact_definition';
const sliceMarker = 'experimental_local_planning_slice';
const legacySliceReason = 'Local planning slice elapsed; original offline request preserved';
const budgetMs = 45000;
export const cases = Object.freeze({
  'parallax': 'Define parallax.',
  'elasticity': 'Define elasticity.',
  'escape-velocity': 'Define escape velocity.',
  'angular-momentum': 'Define angular momentum.',
});

function interactionShape(x) {
  return x && Object.keys(x).length===2 &&
    ['handle','scope'].every(k=>typeof x[k]==='string'&&/^[a-f0-9]{64}$/.test(x[k]));
}

export async function probe({port, arm, caseId}) {
  if(!Number.isInteger(port)||port<1024||port>65535||
      !['baseline','candidate','slice'].includes(arm)||!Object.hasOwn(cases,caseId)) throw Error('INVALID_PROBE_ARGUMENTS');
  const origin='http://127.0.0.1:'+port;
  const prompt=cases[caseId];
  const request=(path,signal,body)=>fetch(origin+path,{signal,redirect:'error',
    ...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const common={arm,caseId,budgetMs,qualification:'not_established'};
  const notReady=reason=>({...common,status:'not_ready',stage:'preflight',reason});
  let models;
  try {
    const response=await request('/api/models',AbortSignal.timeout(4000));
    if(!response.ok)return notReady('MODEL_STATUS_UNAVAILABLE');
    models=await response.json();
  } catch {
    return notReady('MODEL_STATUS_UNAVAILABLE');
  }
  const model=models?.tiers?.['3B'];
  const rows=models?.capabilities?.rows;
  if(!model||!Array.isArray(rows))return notReady('MODEL_STATUS_INVALID');
  const matches=rows.filter(row=>row?.tier==='3B');
  if(matches.length!==1||typeof matches[0].snapshotReady!=='boolean')return notReady('MODEL_STATUS_INVALID');
  if(model.id!=='smollm3-3b')return notReady('MODEL_ID_MISMATCH');
  if(model.state!=='ready')return notReady('MODEL_FILES_NOT_READY');
  if(!matches[0].snapshotReady)return notReady('SNAPSHOT_NOT_READY');

  const clock=performance.now();
  const ms=()=>Math.round(performance.now()-clock);
  const deadline=AbortSignal.timeout(budgetMs);
  let authority, planningMs;
  let stage='planning';
  try {
    const planResponse=await request('/api/orchestrate',deadline,{prompt,conversationHistory:[],outboundPermissions:offline});
    const plan=await planResponse.json();
    planningMs=ms();
    if(!planResponse.ok)return {...common,status:'refused',stage,http:planResponse.status,planningMs};
    if(interactionShape(plan.metadata?.interaction)) authority=plan.metadata.interaction;
    const tasks=plan.decomposition?.tasks;
    const task=tasks?.[0];
    const source=plan.metadata?.decomposition_source;
    const validationScope=plan.metadata?.validation_scope;
    const correctArm=arm==='candidate' ? source===definitionMarker
      : arm==='slice' ? source===sliceMarker && validationScope===sliceMarker
      : typeof source==='string' && source!==definitionMarker && source!==sliceMarker
        && validationScope!==sliceMarker && plan.metadata?.decomposition_fallback_reason!==legacySliceReason;
    if(!correctArm||!authority||!Array.isArray(tasks)||tasks.length!==1||task?.id!==1||task.description!==prompt||
      task.hub!=='local'||task.needs_web!==false||
      (task.depends_on!=null&&(!Array.isArray(task.depends_on)||task.depends_on.length!==0))||task.allow9B===true||
      task.selected_model!==model.id||plan.metadata?.outbound_permissions?.web!==false||
      plan.metadata?.outbound_permissions?.cloud!==false)
      return {...common,status:'unmatched_plan',stage,planningMs};

    stage='execution';
    if(ms()>=budgetMs)return {...common,status:'timeout',stage,planningMs,totalMs:ms()};
    const execution=await request('/api/execute-task',deadline,{
      interaction:authority,taskId:task.id,description:task.description,hub:task.hub,
      needs_web:task.needs_web,reasoning_type:task.reasoning_type??'unknown',hub_hint:task.hub_hint,
      complexity:Number.isFinite(task.original_complexity)?task.original_complexity:null,
      selected_model:task.selected_model,allow9B:task.allow9B===true,
      outboundPermissions:offline,conversationHistory:[{role:'user',content:prompt}],
    });
    const answer=await execution.json();
    const totalMs=ms();
    const success=execution.ok&&answer.execution_status==='completed'&&answer.executed_hub==='local'
      &&answer.web_augmented===false&&answer.model_used===model.id&&
      typeof answer.output==='string'&&answer.output.trim()!==''&&answer.output.length<=16384;
    return {...common,status:totalMs>budgetMs?'timeout':success?'answer_for_blind_review':'no_matching_answer',
      stage,http:execution.status,modelId:model.id,planningMs,totalMs,
      ...(success&&totalMs<=budgetMs?{answer:answer.output}:{})};
  } catch {
    return {...common,status:deadline.aborted?'timeout':'transport_or_contract_error',stage,planningMs,totalMs:ms()};
  } finally {
    if(authority)try {
      // Release only this probe's interaction. This endpoint does not prove
      // native process quiescence, cold state, or owned cleanup.
      const cancel=await request('/api/cancel-interaction',AbortSignal.timeout(2000),{interaction:authority});
      await cancel.arrayBuffer();
    } catch { /* no automatic retry or process kill */ }
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    if(process.argv.length!==5)throw Error('Usage: node probe.mjs PORT baseline|candidate|slice CASE_ID');
    console.log(JSON.stringify(await probe({port:Number(process.argv[2]),arm:process.argv[3],caseId:process.argv[4]}),null,2));
  } catch(e) {console.error(e.message);process.exitCode=2;}
}
