import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseCounters,parsePressure,parseReadBytes,readScopeDiagnostics} from '../scripts/lib/scope_diagnostics.mjs';

test('counter parser preserves unavailable and rejects malformed/unsafe values', () => {
  assert.deepEqual(parseCounters('anon 42\nfile -1\npgmajfault 9007199254740992\n', ['anon','file','pgmajfault']),
    {anon:42,file:null,pgmajfault:null});
  assert.deepEqual(parseCounters(null,['file']),{file:null});
  assert.deepEqual(parseCounters('file 1 extra',['file']),{file:null});
  assert.deepEqual(parseCounters('x'.repeat(65537),['file']),{file:null});
});
test('PSI and block reads remain counters, not speed estimates', () => {
  assert.deepEqual(parsePressure('some avg10=1.25 avg60=0 total=42\nfull avg10=0 total=2'),
    {some:{avg10Percent:1.25,totalUs:42},full:{avg10Percent:0,totalUs:2}});
  assert.deepEqual(parsePressure('some avg10=101 total=1'),{some:null,full:null});
  assert.deepEqual(parsePressure('some avg10= total=1'),{some:null,full:null});
  assert.equal(parseReadBytes('259:0 rbytes=100 wbytes=3\n259:1 rbytes=20'),120);
  assert.equal(parseReadBytes(''),null);
  assert.equal(parseReadBytes('259:0 rbytes=9007199254740992'),null);
  assert.equal(parseReadBytes('259:0 rbytes=100\n259:1 wbytes=20'),null);
  assert.equal(parseReadBytes('259:0 rbytes=100\n259:1 rbytes=bad'),null);
  assert.equal(parseReadBytes('259:0 rbytes=100 rbytes=20'),null);
  assert.equal(parseReadBytes('259:0 rbytes=100\n259:0 rbytes=20'),null);
});
test('scoped read handles missing counters and rejects traversal', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'chloq-scope-counter-test-'));
  try {
    fs.mkdirSync(path.join(root,'owned'));
    fs.writeFileSync(path.join(root,'owned','memory.current'),'123\n');
    fs.writeFileSync(path.join(root,'owned','memory.peak'),'456\n');
    const result = readScopeDiagnostics('/owned',root);
    assert.equal(result.memoryBytes,123);
    assert.equal(result.memoryPeakBytes,456);
    assert.equal(result.swapBytes,null);
    assert.equal(result.memory.file,null);
    for (const bad of ['','/','../outside','/../outside','/owned/../outside','/./owned'])
      assert.throws(()=>readScopeDiagnostics(bad,root));
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
