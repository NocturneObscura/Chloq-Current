import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import {checkDocumentation,documentSections} from '../scripts/check_documentation.mjs';
function fixture(){
  const root='/synthetic-doc-root',files=new Map(),source='export const fixture=true;\n';
  const set=(name,text)=>files.set(path.join(root,name),text);
  for(const [name,sections] of Object.entries(documentSections))set(name,
    'Reviewed: 2026-10-09.\n'+sections.map(s=>`## ${s}`).join('\n'));
  set('backend/fixture.js',source);
  set('ARCHITECTURE.md',files.get(path.join(root,'ARCHITECTURE.md'))+'\n[Fixture](backend/fixture.js)\n');
  const baseline={version:1,reviewed:'2026-10-09',sources:{'backend/fixture.js':crypto.createHash('sha256').update(source).digest('hex')}};
  const sync=()=>set('docs/documentation-baseline.json',JSON.stringify(baseline));sync();
  const check=()=>checkDocumentation(root,{readText:f=>{if(!files.has(f))throw Error('missing');return files.get(f);},
    exists:f=>files.has(f),sourcePaths:()=>['backend/fixture.js']});
  return {root,files,set,baseline,sync,check};
}
test('documentation check accepts reviewed fixture without mutation',()=>{
  const f=fixture(),before=[...f.files];assert.deepEqual(f.check(),[]);assert.deepEqual([...f.files],before);
});
test('missing documents, sections, review dates and links fail closed',()=>{
  const f=fixture();f.files.delete(path.join(f.root,'SECURITY.md'));
  f.set('WORKFLOW.md','[Missing](missing.js)\n[Escape](../private.txt)');
  const errors=f.check().join('\n');
  for(const phrase of ['Missing document','Missing section','Missing review date','Broken or escaping link'])assert.ok(errors.includes(phrase));
});
test('source changes, additions, stale entries and undocumented modules require review',()=>{
  const f=fixture();f.set('backend/fixture.js','changed');
  assert.ok(f.check().some(e=>e.includes('changed source')));
  delete f.baseline.sources['backend/fixture.js'];f.baseline.sources['backend/old.js']='f'.repeat(64);f.sync();
  assert.ok(f.check().some(e=>e.includes('Unreviewed source addition')));
  assert.ok(f.check().some(e=>e.includes('Stale source fingerprint')));
  const g=fixture();g.set('ARCHITECTURE.md',g.files.get(path.join(g.root,'ARCHITECTURE.md')).replace('[Fixture](backend/fixture.js)',''));
  assert.ok(g.check().some(e=>e.includes('Undocumented module')));
});
test('invalid baseline and malformed fingerprints are rejected',()=>{
  const f=fixture();f.set('docs/documentation-baseline.json','not JSON');assert.ok(f.check().length);
  const g=fixture();g.baseline.sources['backend/fixture.js']='bad';g.sync();
  assert.ok(g.check().some(e=>e.includes('Invalid source fingerprint')));
});
test('current context entrypoint is required and cannot lose its evidence boundaries',()=>{
  const f=fixture();f.files.delete(path.join(f.root,'docs/CONTEXT_CURRENT.md'));
  assert.ok(f.check().some(e=>e==='Missing document: docs/CONTEXT_CURRENT.md'));
  const g=fixture();g.set('docs/CONTEXT_CURRENT.md','Reviewed: 2026-11-23.\n## Project intent\n');
  assert.ok(g.check().some(e=>e==='Missing section: docs/CONTEXT_CURRENT.md: Evidence and gaps'));
});
