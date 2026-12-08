import assert from 'node:assert/strict';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import test from 'node:test';

const exec = promisify(execFile);
const driver = fileURLToPath(new URL('./native_note_trial.mjs',import.meta.url));
const rules = {web:false,cloud:false};
const modelId = 'smollm3-3b';

// This server is a synthetic protocol fixture bound to loopback, not CHLOQ.
// It cannot count as evidence of native inference, privacy, timing or cleanup.
async function exercise({answer='Fern',ready=true,scope='local_only'}={}){
  let note, projectId, revision=0, prior, prompt, descriptor;
  const calls=[],fixtureFaults=[];
  const authority={handle:'a'.repeat(64),scope:'b'.repeat(64)};
  const tasks=[
    {id:1,description:'Read the active dock',hub:'local',needs_web:false,selected_model:modelId},
    {id:2,description:'Apply the weight rule',hub:'local',needs_web:false,selected_model:modelId,depends_on:[1]}
  ];
  const project=()=>({projectId,revision:String(revision),notes:[note]});
  const server=createServer(async(req,res)=>{
    const json=(body,http=200)=>{res.writeHead(http,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
    try{
      calls.push(req.url);
      const list=[];for await(const b of req)list.push(b);
      const p=list.length?JSON.parse(Buffer.concat(list)):null;
      switch(req.url){
        case '/api/models':
          assert.equal(req.method,'GET');
          return json({runtime:{present:ready,nativeSupported:ready},
            tiers:{'3B':{id:modelId,state:'ready',admission:{runnableNow:ready}}},
            capabilities:{rows:[{tier:'3B',snapshotReady:ready}]}});
        case '/api/project-memory/save': {
          assert.equal(p.privateMode,false);assert.equal(p.enabled,true);assert.equal(p.note.approved,true);
          if(revision===0){assert.equal(p.expectedRevision,null);assert.match(p.note.text,/Active dock: Alder\./);projectId=p.projectId;}
          else {assert.equal(p.projectId,projectId);assert.equal(p.expectedRevision,String(revision));assert.equal(p.note.id,'n:synthetic');assert.match(p.note.text,/Active dock: Indigo\./);}
          note={...p.note,id:'n:synthetic',source:{...p.note.source,id:'s:synthetic'}};
          revision++;
          return json({ok:true,project:project()});
        }
        case '/api/project-memory/list':
          assert.equal(revision,2);assert.equal(p.projectId,projectId);
          return json({ok:true,project:project(),selectionSizing:{baseBytes:100,notes:[{id:note.id,bytes:200}]}});
        case '/api/orchestrate':
          assert.deepEqual(p.outboundPermissions,rules);
          assert.deepEqual(p.projectMemory,{enabled:true,projectId,revision:'2',noteIds:[note.id]});
          assert.equal(p.conversationHistory.length,1);
          assert.equal(p.conversationHistory[0].role,'user');
          assert.match(p.conversationHistory[0].content,/strictly more than 8 kg and strictly less than 12 kg/);
          prior=p.conversationHistory;prompt=p.prompt;
          descriptor={policy:scope,projectId,revision:'2',noteIds:[note.id],sourceIds:[note.source.id],
            contextBytes:300,snapshotBytes:350,snapshotId:'c'.repeat(64)};
          return json({metadata:{interaction:authority,project_memory:descriptor,outbound_permissions:rules,
            final_answer_task_id:2},decomposition:{tasks}});
        case '/api/execute-task': {
          assert.deepEqual(p.interaction,authority);assert.deepEqual(p.outboundPermissions,rules);
          assert.deepEqual(p.conversationHistory,[...prior,{role:'user',content:prompt}]);
          const t=tasks[p.taskId-1];assert.ok(t);assert.equal(p.description,t.description);
          assert.equal(p.hub,'local');assert.equal(p.needs_web,false);assert.equal(p.selected_model,modelId);
          assert.equal(p.partialInput,p.taskId===1?'':'Indigo');
          return json({taskId:p.taskId,execution_status:'completed',executed_hub:'local',model_used:modelId,
            web_augmented:false,project_memory:descriptor,output:p.taskId===1?'Indigo':answer});
        }
        case '/api/cancel-interaction':
          assert.deepEqual(p.interaction,authority);
          return json({cancelled:true});
        default:
          throw Error('Unexpected fixture route');
      }
    }catch(e){fixtureFaults.push(e);json({error:'FIXTURE_CONTRACT_ERROR'},500);}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    let out,code=0;
    try{out=await exec(process.execPath,[driver,'http://127.0.0.1:'+server.address().port],{timeout:7000});}
    catch(e){out=e;code=e.code;}
    assert.equal(fixtureFaults.length,0,fixtureFaults.map(String).join(' ; '));
    return {result:JSON.parse(out.stdout),code,calls};
  }finally{server.close();await once(server,'close');}
}
test('synthetic protocol fixture proves two issued tasks and exact answer grading, not inference',async()=>{
  const {result,code,calls}=await exercise();
  assert.equal(code,0);assert.equal(result.status,'exact_http_answer');assert.equal(result.exactPass,true);
  assert.equal(result.qualification,'not_established');assert.equal(result.nativeProcessEvidence,'external_required');
  assert.equal(result.completedTaskCount,2);
  assert.deepEqual(calls,['/api/models','/api/project-memory/save','/api/project-memory/save',
    '/api/project-memory/list','/api/orchestrate','/api/execute-task','/api/execute-task','/api/cancel-interaction']);
});
test('synthetic protocol fixture rejects the exact 12 kg endpoint as a wrong final answer',async()=>{
  const {result,code}=await exercise({answer:'Fern, Slate'});
  assert.equal(code,1);assert.equal(result.status,'incorrect_http_answer');assert.equal(result.exactPass,false);
});
test('synthetic protocol fixture refuses wrong scope before any worker request and cancels authority',async()=>{
  const {result,code,calls}=await exercise({scope:'cloud'});
  assert.equal(code,1);assert.equal(result.reason,'PLAN_AUTHORITY_OR_LOCAL_SCOPE_UNCONFIRMED');
  assert.equal(calls.includes('/api/execute-task'),false);assert.equal(calls.at(-1),'/api/cancel-interaction');
});
test('synthetic protocol fixture refuses unready runtime before note creation',async()=>{
  const {result,code,calls}=await exercise({ready:false});
  assert.equal(code,1);assert.equal(result.status,'not_ready');assert.deepEqual(calls,['/api/models']);
});
