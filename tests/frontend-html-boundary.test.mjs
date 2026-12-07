import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

function setup(){
  const elements=[];
  const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const element=()=>{const value={value:'',style:{setProperty(){}},classList:{add(){},remove(){}},querySelector:()=>element(),appendChild(){},addEventListener(){}};
    Object.defineProperty(value,'textContent',{set(text){this.innerHTML=escape(text);},get(){return this.innerHTML;}});
    elements.push(value);return value;};
  const context=vm.createContext({document:{getElementById:()=>element(),createElement:element,querySelector:()=>element()},
    window:{addEventListener(){}},console,setTimeout:()=>0});
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
  return {context,elements};
}
test('HTML marker text never grants an untrusted message layout privileges',()=>{
  const {context,elements}=setup();
  context.synthetic='<img src=x onerror="synthetic()"> chatbot-main-response routing-details-toggle';
  vm.runInContext('appendMessage("assistant",synthetic)',context);
  const bubble=elements.find(element=>element.className==='message-bubble');
  assert.ok(!bubble.innerHTML.includes('<img'));assert.match(bubble.innerHTML,/&lt;img/);
});
test('provider model labels and configured model names render only as text',()=>{
  const {context}=setup();
  context.synthetic='<img src=x onerror="synthetic()">';
  context.plan={decomposition:{tasks:[{id:1,description:'Public task',hub:'local',reasoning_type:'general'}]},
    models:{cloudModelName:context.synthetic,localModelSize:context.synthetic},ratio:{after_headroom:1},vector:{c1:1,c2:1,c3:1}};
  context.models={1:context.synthetic};
  const html=vm.runInContext('compileResponseHTML(plan,{1:"public answer"},models,{1:"completed"})',context);
  assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);
});
test('routing sidebar treats every displayed provider field as text',()=>{
  const {context,elements}=setup();
  const sentinel='<img src=x onerror="synthetic()">';
  context.plan={ratio:{local:1,after_headroom:1},vector:{c1:1,c2:1,c3:1},
    decomposition:{tasks:[{id:sentinel,description:'public task',hub:sentinel,original_complexity:sentinel,reasoning_type:sentinel}]},
    execution_plan:{groups:[{group:sentinel,tasks:[sentinel],sequence:sentinel,hub:sentinel}]}};
  vm.runInContext('renderDistributionUI(plan)',context);
  for(const element of elements.filter(element=>['task-item','group-item'].includes(element.className))){
    assert.ok(!element.innerHTML.includes('<img'));
    assert.ok(!/<[^>]+onerror=/.test(element.innerHTML));
  }
});
test('completion never implies verified reasoning and tool verification stays conditional',()=>{
  const {context}=setup();
  context.result={execution_status:'completed',verification_verdict:'verified',execution_kind:'model',llm_inference:true};
  assert.equal(vm.runInContext('taskVerificationLabel(result)',context),'Answer not independently verified.');
  context.result={execution_status:'completed',execution_kind:'deterministic_tool',llm_inference:false,
    verification:{status:'supported',supported:[{outputs:{value:9}}],unresolved:[],factualTruthCertified:false}};
  assert.match(vm.runInContext('taskVerificationLabel(result)',context),/Calculation checked.*assumptions remain unverified/);
  for(const mutation of [{execution_status:'failed'},{llm_inference:true},{verification:{status:'supported'}},
    {verification:{status:'supported',supported:[{}],unresolved:[{}],factualTruthCertified:false}},
    {verification:{status:'supported',supported:[],unresolved:[],factualTruthCertified:false}},
    {verification:{status:'supported',supported:[{}],unresolved:[],factualTruthCertified:true}}]){
    context.mutation=mutation;
    assert.equal(vm.runInContext('taskVerificationLabel({...result,...mutation})',context),'Answer not independently verified.');
  }
});
test('compiled output displays separate verification and escapes task IDs and verdict labels',()=>{
  const {context}=setup();
  const id='<img src=x onerror="synthetic()">';
  context.plan={decomposition:{tasks:[{id,description:'Public task',hub:'local',reasoning_type:'general'}]},
    models:{},ratio:{after_headroom:1},vector:{c1:1,c2:1,c3:1}};
  context.outputs={[id]:'9 J'};context.states={[id]:'completed'};
  context.labels={[id]:id};
  const html=vm.runInContext('compileResponseHTML(plan,outputs,{},states,labels)',context);
  assert.match(html,/completion is not a correctness verdict/);
  assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);
  assert.equal(context.states[id],'completed');
  assert.match(vm.runInContext('compileResponseHTML(plan,outputs,{},states)',context),/Answer not independently verified/);
});
