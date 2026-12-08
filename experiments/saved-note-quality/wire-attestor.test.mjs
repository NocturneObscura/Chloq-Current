import test from 'node:test';
import assert from 'node:assert/strict';
import {attestSavedNoteWire} from './wire-attestor.mjs';
import {formatProjectMemoryReference,issueProjectMemoryContext,projectMemoryMessages,withProjectMemoryContext}
  from '../../backend/projectMemoryContext.js';

const e='e741a362-59b1-4cf3-8e88-9840f041b993';
const task='Return only the eligible names in note order.';
const rowText='Indigo: Lark 8 kg, Fern 10 kg, Gull 12 kg.';
const prior='Consider only crates more than 8 kg and less than 12 kg.';
const systemInstruction='Answer the local request using only available evidence.';
function fixture({excerpt=rowText}={}){
  const selection={projectId:'indigo',revision:e+':5',notes:[{id:'n:'+e+':1',revision:e+':5',
    text:rowText,source:{id:'s:'+e+':5',excerpt},approved:true,policy:'local_only'}]};
  const history=[{role:'user',content:prior},{role:'assistant',content:'Understood.'}];
  const expected={selection,history,request:task,systemInstruction};
  const reference=formatProjectMemoryReference(selection);
  const cap=issueProjectMemoryContext({snapshotId:'1'.repeat(64),reference,assertCurrent:()=>true});
  const observed=withProjectMemoryContext(cap,()=>projectMemoryMessages([
    {role:'system',content:systemInstruction},...history,{role:'user',content:task},
  ]));
  return {expected,template:structuredClone(observed),generation:structuredClone(observed)};
}
const reason=(f,code)=>assert.deepEqual(attestSavedNoteWire(f),{ok:false,code});
test('accepts real CHLOQ message construction and a different stored source excerpt',()=>{
  for(const f of [fixture(),fixture({excerpt:'Approved manifest excerpt'})]){
    assert.deepEqual(attestSavedNoteWire(f),{ok:true,provenance:'exact_selected_approval_history_and_request',
      templateMatchesGeneration:true});
  }
});
test('refuses a changed strict inequality and a role substitution even when both wire edges match',()=>{
  const f=fixture();
  for(const m of [f.template,f.generation])m[1].content=prior.replace('more than','at least');
  reason(f,'GENERATION_INPUT_MISMATCH');
  const g=fixture();for(const m of [g.template,g.generation])m[1].role='assistant';
  reason(g,'GENERATION_INPUT_MISMATCH');
});
test('refuses downgrading the selected revision or changing the exact final request',()=>{
  const f=fixture();
  f.generation.at(-1).content=f.generation.at(-1).content.replace('Indigo','Alder').replace(e+':5',e+':4');
  reason(f,'GENERATION_INPUT_MISMATCH');
  const g=fixture();g.generation.at(-1).content+=' Add weights.';
  reason(g,'GENERATION_INPUT_MISMATCH');
});
test('does not let moving selected note data into system or an extra message pass',()=>{
  const f=fixture();f.generation.at(-1).role='system';
  reason(f,'GENERATION_INPUT_MISMATCH');
  const g=fixture();g.generation.splice(1,0,{role:'system',content:rowText});
  reason(g,'GENERATION_INPUT_MISMATCH');
});
test('tokenized history or template that differs from the generated input cannot match',()=>{
  const f=fixture();f.template.splice(1,1);
  reason(f,'TEMPLATE_INPUT_MISMATCH');
});
test('unapproved, cross-store or future-source data cannot become evidence',()=>{
  const a=fixture();a.expected.selection.notes[0].approved=false;
  reason(a,'INVALID_SELECTED_APPROVAL');
  const b=fixture();b.expected.selection.notes[0].source.id='s:'+e+':6';
  reason(b,'INVALID_SELECTED_APPROVAL');
  const c=fixture();c.expected.selection.notes[0].id='n:ca874991-3497-47a1-9fbf-12137c19053e:1';
  reason(c,'INVALID_SELECTED_APPROVAL');
});
test('flags intentionally changed prose on the expected side unless predeclared',()=>{
  const f=fixture();f.expected.request+=' '+prior;
  reason(f,'GENERATION_INPUT_MISMATCH');
});
