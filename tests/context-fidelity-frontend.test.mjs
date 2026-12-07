import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {frontend,task,planFor} from './fixtures/final-memory-harness.mjs';

function structuredFrontend() {
 const selected={...task(1,[],'general','Convert 250 cm to m'),selected_model:'local:structured-tool'};
 return frontend({handler:async(url,body)=>{
  if(url==='/api/orchestrate')return {ok:true,json:async()=>planFor([selected])};
  if(body.conversationHistory.length)return {ok:false,status:400,json:async()=>({error:'Structured tools cannot discard prior constraints'})};
  return {ok:true,json:async()=>({execution_status:'completed',output:'2.5 m',model_used:'local:structured-tool'})};
 }});
}

test('first selected structured tool receives prior history while current request stays in description',async()=>{
 const f=structuredFrontend();await f.send('Convert 250 cm to m');
 const [planning,worker]=f.requests;
 assert.deepEqual(planning.body.conversationHistory,[]);
 assert.deepEqual(worker.body.conversationHistory,[]);
 assert.equal(worker.body.description,'Convert 250 cm to m');
 assert.equal(worker.body.selected_model,'local:structured-tool');
 assert.deepEqual(f.history(),[{role:'user',content:'Convert 250 cm to m'},{role:'assistant',content:'2.5 m'}]);
});

test('stale selected structured plan preserves genuine history including identical prior text and refuses',async()=>{
 const f=structuredFrontend();
 f.run('addToHistory("user","Convert 250 cm to m");addToHistory("assistant","Round every answer upward");');
 const before=f.history();await f.send('Convert 250 cm to m');
 assert.deepEqual(f.requests[1].body.conversationHistory,before);
 assert.deepEqual(f.history(),before);
 assert.match(f.main(),/Incomplete response/);
});

test('normal model worker still receives the pending current user record',async()=>{
 const f=frontend();await f.send('PUBLIC_CURRENT_REQUEST');
 assert.deepEqual(f.requests[1].body.conversationHistory,[{role:'user',content:'PUBLIC_CURRENT_REQUEST'}]);
});
test('planning preserves repeated prior turns while reserving the pending record',async()=>{
 const elements=new Map(),element=()=>({value:'',innerHTML:'',style:{},classList:{add(){},remove(){}},querySelector:()=>element(),appendChild(){},addEventListener(){},remove(){}});
 const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);},requests=[];
 const context=vm.createContext({document:{getElementById:get,createElement:element,querySelector:()=>null},window:{addEventListener(){}},console,setTimeout,clearTimeout,AbortController,
  fetch:async(url,request)=>{requests.push(JSON.parse(request.body));return {ok:true,json:async()=>({})};}});
 vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
 vm.runInContext('appendMessage=()=>{};appendThinkingBubble=()=>1;removeThinkingBubble=()=>{};renderDistributionUI=()=>{};runExecutionSimulation=async()=>{};',context);
 for(let i=0;i<17;i++){context.text='PUBLIC earlier '+i;vm.runInContext('addToHistory("user",text)',context);}
 vm.runInContext('addToHistory("user","Same instruction");addToHistory("user","Same instruction");',context);
 const before=JSON.parse(vm.runInContext('JSON.stringify(getHistoryForPayload())',context));get('prompt-input').value='Same instruction';
 await vm.runInContext('sendMessage()',context);
 assert.equal(requests.length,1);assert.equal(requests[0].prompt,'Same instruction');assert.deepEqual(requests[0].conversationHistory,before);
 assert.equal(requests[0].conversationHistory.filter(x=>x.content==='Same instruction').length,2);
});
