import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {probe} from './probe.mjs';

const marker='experimental_intact_definition';
const dry={web:false,cloud:false};
const interaction={handle:'a'.repeat(64),scope:'b'.repeat(64)};
const prompt='Define parallax.';
async function fixture(t,change={}) {
  const hits=[];
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const input=chunks.length?JSON.parse(Buffer.concat(chunks)):undefined;
    hits.push([req.url,input]);
    const ready=change.ready!==false;
    const model={id:'smollm3-3b',state:'ready'};
    let body,status=200;
    if(req.url==='/api/models') {
      body={tiers:{'3B':model},capabilities:{rows:[{tier:'3B',snapshotReady:ready}]}};
      if(Object.hasOwn(change,'models'))body=change.models;
      if(change.redirect){res.writeHead(302,{Location:'/redirect-canary'});res.end();return;}
    } else if(req.url==='/api/orchestrate') {
      body={metadata:{interaction,decomposition_source:change.arm??marker,outbound_permissions:dry,...change.metadata},
        decomposition:{tasks:[{id:1,description:prompt,hub:'local',needs_web:false,
          depends_on:null,reasoning_type:'unknown',selected_model:model.id,...change.task}]}};
    } else if(req.url==='/api/execute-task') {
      body={execution_status:'completed',executed_hub:'local',web_augmented:false,
        model_used:model.id,output:'An apparent position shift when the viewing position changes.',...change.result};
    } else if(req.url==='/api/cancel-interaction') body={cancelled:true,native_quiescence:'unconfirmed'};
    else {body={error:'unexpected'};status=400;}
    res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return {hits, opts:{port:server.address().port,arm:'candidate',caseId:'parallax'}};
}
test('records the same authorized whole prompt, real API shape, and one common deadline',async t=>{
  const {hits,opts}=await fixture(t);
  const r=await probe(opts);
  assert.equal(r.status,'answer_for_blind_review');
  assert.equal(r.qualification,'not_established');
  assert.equal(r.budgetMs,45000);
  assert.ok(r.totalMs>=r.planningMs);
  assert.deepEqual(hits[1][1],{prompt,conversationHistory:[],outboundPermissions:dry});
  assert.deepEqual(hits[2][1].conversationHistory,[{role:'user',content:prompt}]);
  assert.deepEqual(hits[2][1].interaction,interaction);
  assert.deepEqual(hits[2][1].outboundPermissions,dry);
  assert.deepEqual(hits[3],['/api/cancel-interaction',{interaction}]);
});
test('preflight failure never reaches planning',async t=>{
  const {hits,opts}=await fixture(t,{ready:false});
  assert.equal((await probe(opts)).status,'not_ready');
  assert.deepEqual(hits.map(x=>x[0]),['/api/models']);
});
test('a redirect is never followed',async t=>{
  const {hits,opts}=await fixture(t,{redirect:true});
  assert.equal((await probe(opts)).status,'not_ready');
  assert.deepEqual(hits.map(x=>x[0]),['/api/models']);
});
test('wrong arm, cloud plan, dependency, and different model never reach execute',async t=>{
  for(const ch of [{arm:'local_model'},{task:{hub:'cloud'}},{task:{depends_on:[2]}},{task:{selected_model:'other'}}]){
    const {hits,opts}=await fixture(t,ch);
    assert.equal((await probe(opts)).status,'unmatched_plan');
    assert.deepEqual(hits.map(x=>x[0]),['/api/models','/api/orchestrate','/api/cancel-interaction']);
  }
});
test('wrong model response never becomes an answer for review',async t=>{
  const {opts}=await fixture(t,{result:{model_used:'different'}});
  const r=await probe(opts);
  assert.equal(r.status,'no_matching_answer');
  assert.equal(r.answer,undefined);
});

test('malformed readiness data is contained and never reaches planning',async t=>{
  for(const malformed of [null, {tiers:{'3B':{id:'smollm3-3b',state:'ready'}},capabilities:{rows:{}}}]){
    const {hits,opts}=await fixture(t,{models:malformed});
    const r=await probe(opts);
    assert.equal(r.status,'not_ready');
    assert.equal(r.reason,'MODEL_STATUS_INVALID');
    assert.deepEqual(hits.map(x=>x[0]),['/api/models']);
  }
});
test('conflicting readiness rows cannot admit a trial',async t=>{
  const {hits,opts}=await fixture(t,{models:{tiers:{'3B':{id:'smollm3-3b',state:'ready'}},
    capabilities:{rows:[{tier:'3B',snapshotReady:true},{tier:'3B',snapshotReady:false}]}}});
  const r=await probe(opts);
  assert.equal(r.status,'not_ready');
  assert.equal(r.reason,'MODEL_STATUS_INVALID');
  assert.deepEqual(hits.map(x=>x[0]),['/api/models']);
});
test('known not-ready reasons distinguish missing model files from a failed snapshot and reveal no paths',async t=>{
  for(const [state,snapshotReady,reason] of [['missing',false,'MODEL_FILES_NOT_READY'],['ready',false,'SNAPSHOT_NOT_READY']]){
    const {opts}=await fixture(t,{models:{tiers:{'3B':{id:'smollm3-3b',state,path:'/ignore/private/path'}},
      capabilities:{rows:[{tier:'3B',snapshotReady,note:'ignore untrusted diagnostic text'}]}}});
    const r=await probe(opts);
    assert.equal(r.status,'not_ready');
    assert.equal(r.reason,reason);
    assert.doesNotMatch(JSON.stringify(r),/private\/path|untrusted diagnostic text/);
  }
});

const sliceMarker='experimental_local_planning_slice';
const legacySliceReason='Local planning slice elapsed; original offline request preserved';
test('a planning-slice fallback can never be scored as a baseline result',async t=>{
  for(const change of [
    {arm:'intact_offline_policy',metadata:{decomposition_fallback_reason:legacySliceReason}},
    {arm:sliceMarker,metadata:{validation_scope:sliceMarker}},
  ]){
    const {hits,opts}=await fixture(t,change);
    assert.equal((await probe({...opts,arm:'baseline'})).status,'unmatched_plan');
    assert.deepEqual(hits.map(x=>x[0]),['/api/models','/api/orchestrate','/api/cancel-interaction']);
  }
});
test('slice arm requires its exact metadata; neither an ordinary fallback nor the definition shortcut can satisfy it',async t=>{
  for(const [change,expected] of [
    [{arm:sliceMarker,metadata:{validation_scope:sliceMarker}},'answer_for_blind_review'],
    [{arm:sliceMarker,metadata:{validation_scope:'intact_offline_policy'}},'unmatched_plan'],
    [{arm:'intact_offline_policy',metadata:{decomposition_fallback_reason:legacySliceReason}},'unmatched_plan'],
    [{arm:marker},'unmatched_plan'],
  ]){
    const {hits,opts}=await fixture(t,change);
    assert.equal((await probe({...opts,arm:'slice'})).status,expected);
    assert.equal(hits.some(([path])=>path==='/api/execute-task'),expected==='answer_for_blind_review');
  }
});
test('ordinary offline fallback remains a valid baseline when otherwise paired',async t=>{
  const {opts}=await fixture(t,{arm:'intact_offline_policy'});
  assert.equal((await probe({...opts,arm:'baseline'})).status,'answer_for_blind_review');
});
