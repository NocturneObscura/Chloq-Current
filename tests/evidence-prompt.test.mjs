import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEvidencePrompt } from '../backend/evidencePrompt.js';
test('current-fact evidence refuses missing sources and forbids invented price inputs', () => {
  assert.throws(() => buildEvidencePrompt('price', []), error=>error.code==='SEARCH_EVIDENCE_UNAVAILABLE'&&/No usable/.test(error.message));
  assert.throws(() => buildEvidencePrompt('price', [{ url: 'javascript:bad', snippet: '999' }]), /No usable/);
  const prompt = buildEvidencePrompt('compute z', [{ url: 'https://example.com/quote', snippet: 'quote unavailable' }], 'test-time');
  assert.match(prompt, /NOT the source publication time/);
  assert.match(prompt, /unknown price as zero/);
  assert.match(prompt, /https:\/\/example.com\/quote/);
});
test('whole evidence admits exactly12000 serialized UTF8 bytes and refuses one extra byte',()=>{
 const row={url:'https://example.org/quote',snippet:''};
 const overhead=Buffer.byteLength(JSON.stringify([row]));row.snippet='x'.repeat(12000-overhead);
 const accepted=buildEvidencePrompt('PUBLIC task tail',[row],'public-time');
 assert.ok(accepted.includes(JSON.stringify([row])));assert.ok(accepted.endsWith('PUBLIC task tail'));
 assert.throws(()=>buildEvidencePrompt('PUBLIC task tail',[{...row,snippet:row.snippet+'x'}]),error=>error.status===413&&error.code==='SEARCH_EVIDENCE_TOO_LARGE');
});
test('Unicode and JSON escapes count as actual bytes; oversized evidence cannot lose a row or suffix silently',()=>{
 const rows=[{url:'https://example.org/first',snippet:'PUBLIC_HEAD_'+'雪'.repeat(4000)+'_PUBLIC_TAIL'},
  {url:'https://example.org/second',snippet:'PUBLIC_ROW_TWO_MARKER'}];
 assert.throws(()=>buildEvidencePrompt('PUBLIC task',rows),error=>error.code==='SEARCH_EVIDENCE_TOO_LARGE');
 const small=rows.map(r=>({...r,snippet:r.snippet.replace('雪'.repeat(4000),'\\"雪\\n')}));
 const accepted=buildEvidencePrompt('PUBLIC task',small);assert.ok(accepted.includes(JSON.stringify(small)));
 assert.match(accepted,/PUBLIC_TAIL/);assert.match(accepted,/PUBLIC_ROW_TWO_MARKER/);
});
test('local snippet formatting uses the same whole evidence byte admission',async()=>{
 const {formatSearchContext}=await import('../backend/webSearch.js');
 const rows=[{url:'https://example.org/quote',title:'Public source',snippet:'雪'.repeat(4100)}];
 assert.throws(()=>formatSearchContext(rows,'PUBLIC query'),error=>error.code==='SEARCH_EVIDENCE_TOO_LARGE'&&error.status===413);
 assert.match(formatSearchContext([],'PUBLIC query'),/current facts could not be verified/);
});
