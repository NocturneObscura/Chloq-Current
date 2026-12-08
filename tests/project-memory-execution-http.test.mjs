import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import http from 'node:http';

const base={projectId:'harbor-demo',enabled:true,privateMode:false};
const fullBrief=('PUBLIC_MEMORY_PORT_4317. Keep deployment local; retain source revisions and ask before changing the port. ').repeat(5).slice(0,500);
const note={text:fullBrief,approved:true,source:{label:'Public fixture',excerpt:fullBrief}};
async function app(t, noteIntact = false) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-memory-execution-'));fs.mkdirSync(path.join(dir,'keys'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/memory-execution-mocks.mjs','backend/server.js'],{
    env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_EXPERIMENT_INTACT_LOCAL_NOTE:noteIntact?'1':'0',
      CHLOQ_KEYSTORE_DIR:path.join(dir,'keys'),CHLOQ_PROJECT_MEMORY_DIR:path.join(dir,'records')},stdio:['ignore','pipe','pipe']});
  let errors='';child.stderr.on('data',chunk=>{errors+=chunk;});
  const endpoint=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+errors)),10000);
    child.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/localhost:(\d+)/);if(match){clearTimeout(timer);resolve('http://127.0.0.1:'+match[1]);}});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('SERVER_EXIT '+errors));});});
  t.after(async()=>{child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else child.once('exit',resolve);});fs.rmSync(dir,{recursive:true,force:true});});
  const post=async(route,payload)=>{const r=await fetch(endpoint+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.json()};};
  const read=name=>{const file=path.join(dir,'keys',name);return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[];};
  return {post,endpoint,dir,inputs:()=>read('memory-inputs.jsonl'),audit:()=>read('request-audit.jsonl')};
}
async function selection(server) {
  const saved=await server.post('project-memory/save',{...base,expectedRevision:null,note});assert.equal(saved.status,200,JSON.stringify(saved.body));
  const project=saved.body.project;return {...base,revision:project.revision,noteIds:[project.notes[0].id]};
}
const planPayload=projectMemory=>({prompt:'Extract the public port from the approved brief.',projectMemory});
const taskPayload=plan=>{const t=plan.decomposition.tasks[0];return {...t,taskId:t.id,complexity:Number.isFinite(t.original_complexity)?t.original_complexity:null,reasoning_type:t.reasoning_type??'unknown',selected_model:t.selected_model||undefined,allow9B:t.allow9B===true,interaction:plan.metadata.interaction};};

test('HTTP selected reference reaches planner, validator and worker; omitted echo retains local-only scope',async t=>{
  const server=await app(t),selected=await selection(server);
  delete selected.privateMode;
  const planned=await server.post('orchestrate',planPayload(selected));assert.equal(planned.status,200,JSON.stringify(planned.body));
  assert.equal(planned.body.metadata.project_memory.revision,selected.revision);
  assert.equal(JSON.stringify(planned.body.metadata.project_memory).includes(note.text),false);
  const completed=await server.post('execute-task',taskPayload(planned.body));assert.equal(completed.status,200,JSON.stringify(completed.body));
  assert.equal(completed.body.execution_status,'completed');assert.equal(completed.body.project_memory.revision,selected.revision);
  const inputs=server.inputs(),generations=inputs.filter(input=>input.target.endsWith('/v1/chat/completions'));
  assert.equal(generations.length,3);
  for(const input of generations){assert.ok(input.messages.at(-1).content.includes(note.text));assert.equal(input.messages.filter(message=>message.role==='system').some(message=>message.content.includes(note.text)),false);}
  assert.equal(server.audit().some(row=>row.url==='CREDENTIAL_RESOLUTION_ATTEMPT'||row.url.startsWith('https:')),false);
  assert.equal(inputs.filter(input=>input.target.endsWith('/apply-template')).length,3);
});

test('selection ingress refuses private, malformed, standalone and simulated memory before store/model work',async t=>{
  const server=await app(t),valid={enabled:true,projectId:'harbor-demo',revision:'12345678-1234-4234-8234-123456789abc:1',noteIds:['n:12345678-1234-4234-8234-123456789abc:2']};
  for(const privacy of [{privateMode:true},{privacyToken:'unknown-public-token'}]) {
    const r=await server.post('orchestrate',{...planPayload(valid),...privacy});assert.equal(r.status,403);
  }
  for(const projectMemory of [null,{...valid,noteIds:[]},{...valid,policy:'cloud'}, {...valid,text:note.text}]) {
    const r=await server.post('orchestrate',planPayload(projectMemory));assert.equal(r.status,400);
  }
  for(const fields of [{projectMemory:valid},{memoryReference:{snapshotId:'a'.repeat(64)}}]) {
    const r=await server.post('execute-task',{description:'Public fixture',hub:'local',taskId:1,...fields});assert.equal(r.status,403);
  }
  const simulated=await server.post('orchestrate',{...planPayload(valid),mockMode:true});assert.equal(simulated.status,400);
  assert.equal(fs.existsSync(path.join(server.dir,'records')),false);assert.equal(server.inputs().length,0);
});

test('memory planning failures, web and cloud routing never create a cloud-permitted plan',async t=>{
  const server=await app(t),selected=await selection(server);delete selected.privateMode;
  for(const marker of ['PUBLIC_BAD_PLAN','PUBLIC_WEB_PLAN','PUBLIC_CLOUD_PLAN']) {
    const r=await server.post('orchestrate',{...planPayload(selected),prompt:'Extract public data '+marker});
    assert.equal(r.status,503,JSON.stringify(r.body));assert.equal(r.body.error,'MEMORY_LOCAL_EXECUTION_UNAVAILABLE');
    const deadline=Date.now()+3000;
    while(fs.existsSync(path.join(server.dir,'records','.recall-owner'))) {
      assert.ok(Date.now()<deadline,'Failed unpublished plan retained its writer lease');await new Promise(resolve=>setTimeout(resolve,10));
    }
  }
  assert.equal(server.audit().some(row=>row.url==='CREDENTIAL_RESOLUTION_ATTEMPT'||row.url.startsWith('https:')),false);
});

test('whole-reference overflow preserves its precise refusal and releases the unpublished snapshot',async t=>{
  const server=await app(t),text='Public source '+ 'x'.repeat(850);
  const saved=await server.post('project-memory/save',{...base,expectedRevision:null,note:{...note,text,source:{label:'Public fixture',excerpt:'Public short source excerpt'}}});assert.equal(saved.status,200,JSON.stringify(saved.body));
  const project=saved.body.project,selected={enabled:true,projectId:base.projectId,revision:project.revision,noteIds:[project.notes[0].id]};
  const refused=await server.post('orchestrate',planPayload(selected));
  assert.equal(refused.status,413,JSON.stringify(refused.body));assert.equal(refused.body.error,'MEMORY_CONTEXT_TOO_LARGE');
  const deadline=Date.now()+3000;
  while(fs.existsSync(path.join(server.dir,'records','.recall-owner'))) {
    assert.ok(Date.now()<deadline,'Overflow retained its writer lease');await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(server.inputs().length,0);
});

test('bound worker cannot switch policy, use shortcuts/graphs or survive project mutation',async t=>{
  const server=await app(t),selected=await selection(server);delete selected.privateMode;
  const fresh=async()=>{const r=await server.post('orchestrate',planPayload(selected));assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
  for(const change of [{hub:'cloud'},{needs_web:true},{selected_model:'local:greeting-rule',description:'hello'},
    {selected_model:'local:structured-tool',description:'2 + 2'}, {memoryReference:{snapshotId:'a'.repeat(64)}},
    {projectMemory:selected},{description:'PUBLIC_WORKER_FAILURE'}]) {
    const planned=await fresh(),r=await server.post('execute-task',{...taskPayload(planned),...change});
    assert.ok(r.status>=400,JSON.stringify(r.body));assert.equal(JSON.stringify(r.body).includes(note.text),false);
  }
  const graphPlan=await fresh(),graph=await server.post('execute-graph',{...taskPayload(graphPlan),graph:{}});
  // No graph was issued for this memory-bound model task. Refuse at authority
  // admission, before the old downstream unsupported-memory400 or task claim.
  assert.equal(graph.status,403);
  const correctRetry=await server.post('execute-task',taskPayload(graphPlan));assert.equal(correctRetry.status,200);assert.equal(correctRetry.body.execution_status,'completed');
  const cancelledPlan=await fresh();
  const stopped=await server.post('cancel-interaction',{interaction:cancelledPlan.metadata.interaction});
  assert.equal(stopped.status,200);assert.equal(stopped.body.cancelled,true);
  const afterStop=server.inputs().length;
  const cancelled=await server.post('execute-task',taskPayload(cancelledPlan));
  assert.equal(cancelled.status,409);assert.equal(cancelled.body.error,'INTERACTION_CANCELLED');
  assert.equal(server.inputs().length,afterStop);

  const stalePlan=await fresh();
  const changed=await server.post('project-memory/save',{...base,expectedRevision:selected.revision,note:{...note,id:selected.noteIds[0],text:'PUBLIC_CORRECTED_PORT_5328'}});assert.equal(changed.status,200);
  const beforeStale=server.inputs().length;
  const stale=await server.post('execute-task',taskPayload(stalePlan));assert.equal(stale.status,409);
  assert.equal(server.inputs().length,beforeStale);
  assert.equal(stale.body.error,'MEMORY_SNAPSHOT_STALE');
  assert.equal(server.audit().some(row=>row.url==='CREDENTIAL_RESOLUTION_ATTEMPT'||row.url.startsWith('https:')),false);
});

test('mutation during actual context probing prevents generation and stale answer publication',async t=>{
  const server=await app(t),selected=await selection(server);delete selected.privateMode;
  const planned=await server.post('orchestrate',{...planPayload(selected),prompt:'PUBLIC_PAUSE_PROBE'});assert.equal(planned.status,200);
  const before=server.inputs().filter(input=>input.target.endsWith('/v1/chat/completions')).length;
  fs.writeFileSync(path.join(server.dir,'keys','probe-arm'),'public');
  const worker=server.post('execute-task',taskPayload(planned.body));
  const deadline=Date.now()+5000;
  while(!fs.existsSync(path.join(server.dir,'keys','probe-paused'))) {
    assert.ok(Date.now()<deadline,'Worker did not enter actual context probe');await new Promise(resolve=>setTimeout(resolve,10));
  }
  const saved=await server.post('project-memory/save',{...base,expectedRevision:selected.revision,note:{...note,id:selected.noteIds[0],text:'PUBLIC_CORRECTED_PORT_5328'}});
  assert.equal(saved.status,200,JSON.stringify(saved.body));fs.writeFileSync(path.join(server.dir,'keys','probe-release'),'public');
  const stopped=await worker;assert.equal(stopped.status,409,JSON.stringify(stopped.body));
  assert.equal(server.inputs().filter(input=>input.target.endsWith('/v1/chat/completions')).length,before);
  assert.equal(stopped.body.error,'MEMORY_SNAPSHOT_STALE');
  assert.notEqual(stopped.body.execution_status,'completed');assert.equal(JSON.stringify(stopped.body).includes(note.text),false);
});

test('omitting an issued model refuses; a memory-bound greeting still uses the correct context-aware retry',async t=>{
  const server=await app(t),selected=await selection(server);delete selected.privateMode;
  const planned=await server.post('orchestrate',{...planPayload(selected),prompt:'hello'});assert.equal(planned.status,200);
  const before=server.inputs().length;
  const wrong=await server.post('execute-task',{...taskPayload(planned.body),selected_model:null});assert.equal(wrong.status,403);assert.equal(wrong.body.error,'INTERACTION_TASK_MISMATCH');assert.equal(server.inputs().length,before);
  const completed=await server.post('execute-task',taskPayload(planned.body));
  assert.equal(completed.status,200);assert.equal(completed.body.output,'SYNTHETIC_PUBLIC_OUTPUT');
  assert.equal(completed.body.project_memory.revision,selected.revision);
  const generated=server.inputs().filter(input=>input.target.endsWith('/v1/chat/completions'));
  assert.equal(generated.length,3);assert.ok(generated.at(-1).messages.at(-1).content.includes(note.text));
});

test('chunk-split UTF8 prompt is preserved and malformed execution bytes refuse before model work',async t=>{
  const server=await app(t),selected=await selection(server);delete selected.privateMode;
  const prompt='Extract the public 雪 port.',encoded=Buffer.from(JSON.stringify({...planPayload(selected),prompt}));
  const split=encoded.indexOf(Buffer.from('雪'))+1;
  const planned=await new Promise((resolve,reject)=>{
    const request=http.request(server.endpoint+'/api/orchestrate',{method:'POST',headers:{'Content-Type':'application/json'}},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
    });
    request.on('error',reject);request.write(encoded.subarray(0,split));setTimeout(()=>request.end(encoded.subarray(split)),20);
  });
  assert.equal(planned.status,200);assert.equal(planned.body.decomposition.tasks[0].description,prompt);
  const before=server.inputs().length;
  for(const route of ['orchestrate','execute-task','execute-graph']) {
    const payload=route==='orchestrate'?{...planPayload(selected),prompt:'PUBLIC_BAD_BYTE'}:{...taskPayload(planned.body),description:'PUBLIC_BAD_BYTE'};
    const bytes=Buffer.from(JSON.stringify(payload));bytes[bytes.indexOf(Buffer.from('PUBLIC_BAD_BYTE'))]=0xff;
    const r=await fetch(server.endpoint+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:bytes});assert.equal(r.status,400);
  }
  assert.equal(server.inputs().length,before);
});

test('opt-in intact note path sends only the unchanged request, earlier rule and current saved revision to one worker',async t=>{
  const server=await app(t,true),old=await selection(server);
  const latestText='PUBLIC_LATEST_INDIGO: Fern 10 kg, Lark 8 kg.';
  const revised=await server.post('project-memory/save',{...base,expectedRevision:old.revision,
    note:{...note,id:old.noteIds[0],text:latestText,source:{label:'Public revised fixture',excerpt:latestText}}});
  assert.equal(revised.status,200,JSON.stringify(revised.body));
  const projectMemory={enabled:true,projectId:old.projectId,revision:revised.body.project.revision,noteIds:old.noteIds};
  const prompt='  Which crates at Indigo qualify?  ';
  const rule='Include only weights strictly more than 8 kg and less than 12 kg.';
  const conversationHistory=[{role:'user',content:rule},{role:'assistant',content:'Understood.'}];
  const outboundPermissions={web:false,cloud:false};
  const planned=await server.post('orchestrate',{prompt,projectMemory,conversationHistory,outboundPermissions});
  assert.equal(planned.status,200,JSON.stringify(planned.body));
  assert.equal(planned.body.metadata.decomposition_source,'intact_local_note_trial');
  assert.equal(planned.body.decomposition.tasks.length,1);
  assert.equal(planned.body.decomposition.tasks[0].description,prompt);
  assert.equal(planned.body.metadata.project_memory.revision,projectMemory.revision);
  assert.equal(server.inputs().length,0,'planning must not touch the model');
  const pending=[...conversationHistory,{role:'user',content:prompt}];
  const task=taskPayload(planned.body);
  const dropped=await server.post('execute-task',{...task,conversationHistory:pending.slice(1)});
  assert.equal(dropped.status,403);assert.equal(dropped.body.error,'INTERACTION_CONTEXT_MISMATCH');
  assert.equal(server.inputs().length,0);
  const completed=await server.post('execute-task',{...task,conversationHistory:pending});
  assert.equal(completed.status,200,JSON.stringify(completed.body));
  assert.equal(completed.body.execution_status,'completed');
  assert.equal(completed.body.project_memory.revision,projectMemory.revision);
  const generations=server.inputs().filter(row=>row.target.endsWith('/v1/chat/completions'));
  assert.equal(generations.length,1);
  const template=server.inputs().filter(row=>row.target.endsWith('/apply-template'));
  assert.equal(template.length,1);
  assert.deepEqual(template[0].messages,generations[0].messages);
  assert.equal(generations[0].messages.filter(m=>m.role==='user'&&m.content===rule).length,1);
  assert.ok(generations[0].messages.at(-1).content.includes(latestText));
  assert.ok(generations[0].messages.at(-1).content.endsWith(prompt));
  assert.equal(JSON.stringify(generations).includes(fullBrief),false);
  assert.equal(server.audit().some(row=>row.url==='CREDENTIAL_RESOLUTION_ATTEMPT'||row.url.startsWith('https:')),false);

  const normal=await server.post('orchestrate',{prompt:'Extract public crate names.',projectMemory});
  assert.equal(normal.status,200);
  assert.notEqual(normal.body.metadata.decomposition_source,'intact_local_note_trial');
  const search=await server.post('orchestrate',{prompt:'Search the web for current crate prices.',projectMemory,outboundPermissions});
  assert.equal(search.status,400);
  assert.equal(search.body.error,'MEMORY_CONTEXT_UNSUPPORTED');
});
