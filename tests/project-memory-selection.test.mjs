import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectMemorySelection} from '../frontend/projectMemory.js';
const rev='12345678-1234-4234-8234-123456789abc:1';
const note=id=>({id:'n:'+rev.slice(0,-1)+id,revision:rev,text:'PUBLIC_NOTE_BODY',approved:true,policy:'local_only',
  source:{id:'s:'+id,label:'Public source',reference:'fixture:public',excerpt:'PUBLIC_SOURCE_BODY',excerptSha256:'a'.repeat(64)}});
const project={projectId:'harbor-demo',enabled:true,revision:rev,notes:[note(2),note(3)]};
const sizing={maxContextBytes:1024,baseBytes:200,notes:project.notes.map(n=>({id:n.id,bytes:300}))};

test('explicit whole-note selection retains only metadata, copies state and never calls a transport',()=>{
  const changes=[],transitions=[],selection=createProjectMemorySelection({onChange:(value,transition)=>{changes.push(value);transitions.push(transition);}});
  assert.equal(selection.snapshot().selection,null);assert.equal(changes.length,0);
  assert.equal(selection.select(project,sizing,project.notes[0].id,true),true);
  const state=selection.snapshot();assert.deepEqual(state.selection,{enabled:true,projectId:project.projectId,revision:rev,noteIds:[project.notes[0].id]});
  assert.deepEqual(state.sourceIds,['s:2']);assert.equal(state.contextBytes,500);
  assert.equal(JSON.stringify(state).includes('PUBLIC_NOTE_BODY'),false);assert.equal(JSON.stringify(state).includes('PUBLIC_SOURCE_BODY'),false);
  state.selection.noteIds.length=0;assert.equal(selection.snapshot().selection.noteIds.length,1);
  assert.equal(selection.select(project,sizing,project.notes[1].id,true),true);assert.equal(selection.snapshot().contextBytes,801);
  assert.equal(selection.select(project,sizing,project.notes[0].id,false),true);assert.deepEqual(selection.snapshot().selection.noteIds,[project.notes[1].id]);
  assert.equal(selection.select(project,sizing,project.notes[1].id,false),true);assert.equal(selection.snapshot().selection,null);
  assert.deepEqual(transitions.map(value=>value.enteredLocalReference),[true,false,false,false]);
});

test('whole-note overflow and missing sizing refuse visibly without truncating or silently dropping prior selection',()=>{
  const selection=createProjectMemorySelection();selection.select(project,sizing,project.notes[0].id,true);
  assert.equal(selection.select(project,{...sizing,notes:[sizing.notes[0],{id:project.notes[1].id,bytes:900}]},project.notes[1].id,true),false);
  assert.equal(selection.snapshot().error,'MEMORY_CONTEXT_TOO_LARGE');assert.deepEqual(selection.snapshot().selection.noteIds,[project.notes[0].id]);
  assert.equal(selection.select(project,null,project.notes[1].id,true),false);assert.equal(selection.snapshot().error,'MEMORY_SELECTION_INVALID');
});

test('selection changes notify once; source/project revision changes and mutations clear policy rather than refreshing it',()=>{
  let changes=0;const selection=createProjectMemorySelection({onChange:()=>changes++});
  selection.select(project,sizing,project.notes[0].id,true);selection.select(project,sizing,project.notes[0].id,true);assert.equal(changes,1);
  selection.beforeMutation('other');assert.equal(changes,1);
  selection.beforeMutation(project.projectId);assert.equal(changes,2);assert.equal(selection.snapshot().selection,null);
  selection.select(project,sizing,project.notes[0].id,true);
  selection.reconcile({...project,revision:rev.slice(0,-1)+'4'});assert.equal(selection.snapshot().selection,null);
  selection.select(project,sizing,project.notes[0].id,true);selection.clear();assert.equal(selection.snapshot().selection,null);
  assert.equal(selection.select({...project,notes:[{...project.notes[0],approved:false}]},sizing,project.notes[0].id,true),false);
});
