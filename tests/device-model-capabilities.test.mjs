import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeModelCapabilities} from '../backend/modelCapabilities.js';
import {createProbe,gradeProbe} from '../scripts/check-model-capabilities.mjs';

const status={ '1B':{name:'Micro',state:'ready',admission:{runnableNow:true}},
  '3B':{name:'Small',state:'ready'}, '4B':{name:'Reasoner',state:'missing'},
  '7B':{name:'Medium',state:'ready'}, '8B':{name:'Large',state:'ready'},
  '9B':{name:'Strong compression',state:'missing'} };
const fit={'1B':2564,'3B':4064,'4B':5164,'7B':6864,'8B':7764,'9B':7364};
const view=(avail,reserve=0,native=true,runtimePresent=true)=>summarizeModelCapabilities({tiers:status,metrics:{ram_available_mb:avail},
  reservedMb:reserve,nativeSupported:native,runtimePresent,coldRequired:tier=>fit[tier]});
for(const [ram,expected] of [[2048,null],[3072,'1B'],[4580,'3B'],[5500,'4B'],[7100,'7B'],[7500,'9B'],[11000,'9B']])
  test('profile '+ram+' MiB',()=>assert.equal(view(ram).largestEstimatedFit,expected));
test('boundary, reservations, zero and no swap credit',()=>{
  assert.equal(view(4164,100).largestEstimatedFit,'3B');
  assert.equal(view(4163,100).largestEstimatedFit,'1B');
  assert.equal(view(0).rows[0].memoryFit,false);
  assert.equal(view(8000,Infinity).rows[0].memoryFit,null);
});
test('native hold and missing readiness are distinct from memory',()=>{
  assert.equal(view(11000,0,false).largestPassingSnapshot,null);
  assert.equal(view(11000).largestPassingSnapshot,'1B');
  assert.equal(view(undefined).rows[0].memoryFit,null);
});
test('grader rejects missing/repeated cases and counts timeout as failure',()=>{
  const answers=['B','East','{"room":"Kite"}','291'];
  const modelSha256='a'.repeat(64),runtimeSha256='b'.repeat(64);
  const runs=createProbe().map(({id},i)=>({id,answer:answers[i],outcome:'completed',wallMs:300}));
  const input={runs,modelSha256,runtimeSha256,contextTokens:4096};
  assert.equal(gradeProbe(input).correct,4);
  runs[0].outcome='timeout';
  assert.equal(gradeProbe(input).correct,3);
  runs[0].id=runs[1].id;
  assert.throws(()=>gradeProbe(input),/fixture result/);
});

import {showModelCapabilities} from '../frontend/modelCapabilities.js';
test('screen labels fit, readiness and lack of capability evidence separately',()=>{
  const doc={createElement:tag=>({tag,textContent:'',children:[],append(...rows){this.children.push(...rows);}})};
  doc.createDocumentFragment=()=>doc.createElement('fragment');
  const target={ownerDocument:doc,replaceChildren(node){this.node=node;}};
  showModelCapabilities(target,view(7500,0,false));
  const flatten=n=>[n.textContent,...n.children.flatMap(flatten)];
  const copy=flatten(target.node).join(' ');
  assert.match(copy,/Largest listed cold-start memory fit: 9B/);
  assert.match(copy,/No installed tier met the hardware and file checks/);
  assert.match(copy,/Not benchmarked/);
});

test('missing runtime cannot present installed files as runnable',()=>{
  const report=view(11000,0,true,false);
  assert.equal(report.largestEstimatedFit,'9B');
  assert.equal(report.largestPassingSnapshot,null);
  assert.equal(report.rows[0].installed,true);
  assert.match(report.rows[0].note,/runtime executable/);
  assert.equal(report.rows[0].measuredSkills,null);
});

test('no model fit or ready badge if the RAM observation contradicts its source or total', () => {
  for(const metrics of [
    {ram_available_mb:9000,ram_total_mb:4000},
    {ram_available_mb:9000,metric_sources:{memory:{status:'unavailable'}}},
    {ram_available_mb:null,ram_free_mb:9000}
  ]) {
    const v=summarizeModelCapabilities({tiers:status,metrics,reservedMb:0,nativeSupported:true,runtimePresent:true,coldRequired:tier=>fit[tier]});
    assert.equal(v.availableMb,null);
    assert.equal(v.largestEstimatedFit,null);
    assert.equal(v.largestPassingSnapshot,null);
  }
});

test('an installed executable does not make runtime launch or model integrity verified',()=>{
  const report=view(11000);
  assert.match(report.rows[0].note,/runtime identity.*not checked/i);
  const make=()=>({textContent:'',children:[],append(...nodes){this.children.push(...nodes);}});
  const doc={createElement:make,createDocumentFragment:make};
  const target={ownerDocument:doc,replaceChildren(node){this.node=node;}};
  showModelCapabilities(target,report);
  const flatten=n=>[n.textContent,...n.children.flatMap(flatten)].join(' ');
  const copy=flatten(target.node);
  assert.match(copy,/Largest installed tier meeting hardware and file checks: 1B/);
  assert.match(copy,/CHLOQ doctor.*runtime holds/i);
  assert.doesNotMatch(copy,/passing snapshot checks/i);
});
