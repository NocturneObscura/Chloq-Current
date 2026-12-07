import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('short completed synthesis is not discarded by a guessed hallucination heuristic',()=>{
  const element=()=>({value:'',style:{},classList:{add(){},remove(){}},querySelector:()=>element(),appendChild(){},addEventListener(){}});
  const context=vm.createContext({document:{getElementById:()=>element(),createElement:element,querySelector:()=>element()},window:{addEventListener(){}},console});
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
  vm.runInContext('escapeHtml = text => String(text);',context); // Isolate selection,not DOM escaping.
  context.plan={decomposition:{tasks:[{id:1,description:'Source',hub:'local',reasoning_type:'general'},
    {id:2,description:'Synthesis',hub:'local',reasoning_type:'formatting',depends_on:[1]}]},ratio:{after_headroom:0.5},vector:{c1:1,c2:1,c3:1}};
  context.outputs={1:'Earlier unsupported estimate',2:'9 J'};
  context.states={1:'completed',2:'completed'};
  const html=vm.runInContext('compileResponseHTML(plan,outputs,{},states)',context);
  const main=html.split('<details')[0];
  assert.match(main,/9 J/);assert.ok(!main.includes('Earlier unsupported estimate'));
  context.outputs[2]='An advanced AI assistant is engineered to use tools.';
  assert.match(vm.runInContext('compileResponseHTML(plan,outputs,{},states)',context).split('<details')[0],/advanced AI assistant/);
  context.outputs[2]='[FAILED] No final answer';context.states[2]='failed';
  const failed=vm.runInContext('compileResponseHTML(plan,outputs,{},states)',context).split('<details')[0];
  assert.match(failed,/Incomplete response/);assert.match(failed,/Earlier unsupported estimate/);
});

const cases=JSON.parse(fs.readFileSync(new URL('./fixtures/answer-selection-cases.json',import.meta.url),'utf8'));
for(const fixture of cases)test(`main-answer completeness: ${fixture.name}`,()=>{
  const element=()=>({value:'',style:{},classList:{add(){},remove(){}},querySelector:()=>element(),appendChild(){},addEventListener(){},set textContent(value){this.innerHTML=String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');}});
  const context=vm.createContext({document:{getElementById:()=>element(),createElement:element,querySelector:()=>element()},window:{addEventListener(){}},console});
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
  context.plan={decomposition:{tasks:fixture.tasks},models:{},ratio:{after_headroom:0.5},vector:{c1:1,c2:1,c3:1}};
  context.outputs=fixture.outputs;context.states=fixture.states;
  const main=vm.runInContext('compileResponseHTML(plan,outputs,{},states)',context).split('<details')[0];
  for(const marker of fixture.expected)assert.ok(main.includes(marker),`missing ${marker}`);
  for(const marker of fixture.forbidden)assert.ok(!main.includes(marker),`unexpected ${marker}`);
  assert.match(main,/completion is not a correctness verdict/);
});
