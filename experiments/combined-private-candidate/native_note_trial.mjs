import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';

const budgetMs = 45_000;
const modelId = 'smollm3-3b';
const prior = [{role:'user',content:'For my crate selection, keep only crates weighing strictly more than 8 kg and strictly less than 12 kg. Apply this rule to my next request.'}];
const prompt = 'Using the active dock in the selected project note and my earlier rule, which crates qualify? Return names only.';
const expected = 'Fern';
const outboundPermissions = {web:false,cloud:false};
const receipt = {scope:'native-note-http-diagnostic',fixture:'revised-dock-strict-weight-v1',budgetMs,
  qualification:'not_established',nativeProcessEvidence:'external_required',egressAndCleanupEvidence:'external_required'};
const hex = x => typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail = code => {throw Object.assign(new Error(code),{diagnostic:code});};
const exact = (a,b) => JSON.stringify(a)===JSON.stringify(b);
function validDescriptor(d, selection, sourceId, contextBytes) {
  return d?.policy==='local_only'&&d.projectId===selection.projectId&&d.revision===selection.revision&&
    exact(d.noteIds,selection.noteIds)&&exact(d.sourceIds,[sourceId])&&d.contextBytes===contextBytes&&
    hex(d.snapshotId)&&Number.isInteger(d.snapshotBytes)&&d.snapshotBytes>0&&d.snapshotBytes<=4096;
}

async function run(origin){
  const request=async (path,signal,body) => {
    const r=await fetch(origin+path,{signal,redirect:'error',
      ...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    return {http:r.status,ok:r.ok,body:await r.json()};
  };
  let stage='preflight', authority, start, deadline, planningMs;
  let taskCount=0, completedTaskCount=0;
  const elapsed=()=>start===undefined?undefined:Math.ceil(performance.now()-start);
  try {
    const inventory=await request('/api/models',AbortSignal.timeout(5000));
    const tier=inventory.body?.tiers?.['3B'];
    const row=inventory.body?.capabilities?.rows?.find(x=>x?.tier==='3B');
    if(!inventory.ok||inventory.body?.runtime?.present!==true||inventory.body.runtime.nativeSupported!==true||
        tier?.id!==modelId||tier.state!=='ready'||tier.admission?.runnableNow!==true||row?.snapshotReady!==true)
      fail('LOCAL_3B_PREREQUISITES_NOT_READY');
    stage='note_setup';
    const base={enabled:true,privateMode:false,projectId:'physical-'+randomUUID().slice(0,8)};
    const note=active=>{
      const text='Active dock: '+active+'. Alder dock: Moss 10 kg, Elm 9 kg. Indigo dock: Lark 8 kg, Fern 10 kg, Slate 12 kg.';
      return {text,approved:true,source:{label:'Synthetic dock ledger',excerpt:text}};
    };
    const save=(expectedRevision, note)=>request('/api/project-memory/save',AbortSignal.timeout(5000),{...base,expectedRevision,note});
    const original=await save(null,note('Alder'));
    const first=original.body?.project;
    if(!original.ok||first?.projectId!==base.projectId||typeof first.revision!=='string'||
       first.notes?.length!==1||typeof first.notes[0]?.id!=='string')fail('ORIGINAL_NOTE_NOT_SAVED');
    const revised=await save(first.revision,{...note('Indigo'),id:first.notes[0].id});
    const listed=await request('/api/project-memory/list',AbortSignal.timeout(5000),base);
    const selected=listed.body?.project, selectedNote=selected?.notes?.[0], sizing=listed.body?.selectionSizing;
    if(!revised.ok||!listed.ok||selected?.projectId!==base.projectId||selected.revision===first.revision||
       typeof selected.revision!=='string'||selected.revision!==revised.body?.project?.revision||selected.notes.length!==1||
       selectedNote?.id!==first.notes[0].id||selectedNote.text!==note('Indigo').text||
       typeof selectedNote.source?.id!=='string')fail('REVISED_NOTE_NOT_CONFIRMED');
    const selection={enabled:true,projectId:base.projectId,revision:selected.revision,noteIds:[selectedNote.id]};
    const sizingRow=sizing?.notes?.find(x=>x?.id===selectedNote.id);
    const contextBytes=sizing?.baseBytes+sizingRow?.bytes;
    if(!Number.isSafeInteger(contextBytes)||contextBytes<=0||contextBytes>1024)fail('NOTE_SIZING_UNCONFIRMED');

    stage='planning';
    start=performance.now();
    deadline=AbortSignal.timeout(budgetMs);
    const planResponse=await request('/api/orchestrate',deadline,{prompt,privateMode:false,
      conversationHistory:prior,outboundPermissions,projectMemory:selection});
    planningMs=elapsed();
    if(!planResponse.ok)fail('PLANNING_REFUSED_HTTP_'+planResponse.http);
    const plan=planResponse.body, meta=plan?.metadata, tasks=plan?.decomposition?.tasks;
    if(hex(meta?.interaction?.handle)&&hex(meta.interaction.scope)) authority=meta.interaction;
    if(!authority||meta.simulation_only===true||meta.private_mode===true||meta.planning_experiment!==undefined||
       !validDescriptor(meta.project_memory,selection,selectedNote.source.id,contextBytes)||
       !exact(meta.outbound_permissions?.cloud,false)||!exact(meta.outbound_permissions?.web,false)||
       !Array.isArray(tasks)||tasks.length<1||tasks.length>12)fail('PLAN_AUTHORITY_OR_LOCAL_SCOPE_UNCONFIRMED');
    const ids=new Set(tasks.map(t=>t.id));
    if(ids.size!==tasks.length||tasks.some(t=>!Number.isSafeInteger(t.id)||t.id<1||t.hub!=='local'||
       t.needs_web!==false||t.selected_model!==modelId||typeof t.description!=='string'||
       (t.depends_on!==undefined&&(!Array.isArray(t.depends_on)||t.depends_on.some(x=>!ids.has(x)||x===t.id)))))
      fail('PLAN_NOT_MATCHED_TO_PINNED_LOCAL_MODEL');
    taskCount=tasks.length;
    const finalId=meta.final_answer_task_id??(tasks.length===1?tasks[0].id:null);
    if(!ids.has(finalId))fail('FINAL_TASK_NOT_IDENTIFIED');

    stage='execution';
    const outputs=new Map();
    while(outputs.size<tasks.length){
      if(elapsed()>budgetMs||deadline.aborted)fail('WHOLE_TURN_TIMEOUT');
      const t=tasks.find(t=>!outputs.has(t.id)&&(t.depends_on??[]).every(id=>outputs.has(id)));
      if(!t)fail('TASK_DEPENDENCIES_UNRESOLVED');
      const result=await request('/api/execute-task',deadline,{
        taskId:t.id,interaction:authority,privateMode:false,description:t.description,hub:t.hub,
        partialInput:(t.depends_on??[]).map(id=>outputs.get(id)).join('\n\n'),
        conversationHistory:[...prior,{role:'user',content:prompt}],
        needs_web:t.needs_web,reasoning_type:t.reasoning_type??'unknown',hub_hint:t.hub_hint,
        complexity:Number.isFinite(t.original_complexity)?t.original_complexity:null,
        selected_model:t.selected_model,allow9B:t.allow9B===true,outboundPermissions
      });
      if(!result.ok)fail('EXECUTION_REFUSED_HTTP_'+result.http);
      const r=result.body;
      if(r.taskId!==t.id||r.execution_status!=='completed'||r.executed_hub!=='local'||
         r.model_used!==modelId||r.web_augmented!==false||r.llm_inference===false||
         r.execution_kind==='deterministic_tool'||typeof r.output!=='string'||!r.output.trim()||
         !validDescriptor(r.project_memory,selection,selectedNote.source.id,contextBytes)||
         r.project_memory.snapshotId!==meta.project_memory.snapshotId)fail('EXECUTION_EVIDENCE_UNCONFIRMED');
      outputs.set(t.id,r.output);
      completedTaskCount++;
    }
    const totalMs=elapsed();
    const exactPass=outputs.get(finalId).trim()===expected;
    return {...receipt,stage,status:totalMs>budgetMs?'timeout':exactPass?'exact_http_answer':'incorrect_http_answer',
      modelId,planningMs,totalMs,taskCount,completedTaskCount,approvedRevisionMatched:true,exactPass};
  } catch(error) {
    return {...receipt,stage,status:deadline?.aborted||error.diagnostic==='WHOLE_TURN_TIMEOUT'?'timeout':
      stage==='preflight'?'not_ready':'incomplete',reason:error.diagnostic??'TRANSPORT_OR_CONTRACT_ERROR',
      planningMs,totalMs:elapsed(),taskCount,completedTaskCount};
  } finally {
    if(authority)try{await request('/api/cancel-interaction',AbortSignal.timeout(2000),{interaction:authority});}
    catch{ /* This endpoint alone is not evidence of native process cleanup. */ }
  }
}

const origin=process.argv[2];
if(process.argv.length!==3||!/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(origin)||Number(origin.split(':').at(-1))<1024||Number(origin.split(':').at(-1))>65535){
  console.error('Usage: node native_note_trial.mjs http://127.0.0.1:PORT');
  process.exitCode=2;
}else{
  const result=await run(origin);
  console.log(JSON.stringify(result));
  if(result.status!=='exact_http_answer')process.exitCode=1;
}
