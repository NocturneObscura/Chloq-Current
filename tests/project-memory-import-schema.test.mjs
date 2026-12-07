import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';

async function fixture(t){
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-import-schema-'));t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const store=createProjectMemoryStore({rootDir:path.join(temporary,'records')});
  await store.put('harbor-demo',{text:'Public 雪 e\u0301 fact',approved:true,source:{label:'Public assertion',reference:'not-a-resolved-path',excerpt:'A distinct public source excerpt.',assertedSha256:'a'.repeat(64)}},null);
  return {store,exported:structuredClone(await store.captureProjectExport('harbor-demo'))};
}
const corrupt=error=>error.code==='MEMORY_STORAGE_CORRUPT'&&error.message==='MEMORY_STORAGE_CORRUPT';

test('preservation validation shares production predicates and preserves exact source assertions',async t=>{
  const {validateProjectPreservation}=await import('../backend/projectMemorySchema.js'),{exported}=await fixture(t),before=structuredClone(exported);
  assert.deepEqual(validateProjectPreservation(exported,'harbor-demo'),before);assert.deepEqual(exported,before);
  assert.equal(exported.project.notes[0].source.assertedSha256,'a'.repeat(64));
});

for(const altered of ['kind','origin-version','highwater','epoch','source-hash','policy','approval','private-text','extra-authority','other-project'])
test('untrusted preservation '+altered+' cannot bypass the production record boundary',async t=>{
  const {validateProjectPreservation}=await import('../backend/projectMemorySchema.js'),{exported}=await fixture(t),note=exported.project.notes[0];
  if(altered==='kind')exported.kind='active-memory';
  if(altered==='origin-version')exported.origin.schemaVersion=2;
  if(altered==='highwater')exported.origin.nextSequence=1;
  if(altered==='epoch')exported.origin.storeId='00000000-0000-4000-8000-000000000000';
  if(altered==='source-hash')note.source.excerptSha256='0'.repeat(64);
  if(altered==='policy')note.policy='cloud';
  if(altered==='approval')note.approved=false;
  if(altered==='private-text')note.text='PUBLIC #private should never persist';
  if(altered==='extra-authority')exported.interaction={handle:'PUBLIC_NOT_AUTHORITY'};
  if(altered==='other-project')exported.project.projectId='another-project';
  assert.throws(()=>validateProjectPreservation(exported,'harbor-demo'),corrupt);
});

test('a wellformed authored envelope is data, never authenticated truth or fresh import approval',async t=>{
  const {validateProjectPreservation}=await import('../backend/projectMemorySchema.js'),{exported}=await fixture(t);
  exported.project.notes[0].text='Public user-authored assertion with the same cited excerpt.';
  const result=validateProjectPreservation(exported,'harbor-demo');
  assert.equal(result.project.notes[0].text,exported.project.notes[0].text);
  assert.equal(Object.hasOwn(result,'approval'),false);assert.equal(Object.hasOwn(result,'authenticated'),false);
});

test('an enabled empty project is a valid preservation but is left for the importer to refuse explicitly',async t=>{
  const {validateProjectPreservation}=await import('../backend/projectMemorySchema.js'),{store,exported}=await fixture(t),project=exported.project;
  await store.remove(project.projectId,project.notes[0].id,project.revision);
  const empty=await store.captureProjectExport(project.projectId);assert.equal(validateProjectPreservation(empty,project.projectId).project.notes.length,0);
});
