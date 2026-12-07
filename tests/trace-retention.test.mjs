import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { purgeMetricTraces } from '../backend/traceRetention.js';
test('retention purges expired and legacy content traces and strips unknown fields', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-retention-')),file=path.join(dir,'metrics.jsonl');
  const nowMs=Date.parse('2026-10-02T00:00:00Z');
  try {
    fs.writeFileSync(file,[{schema_version:2,observed_at:'2026-10-01T00:00:00Z',success:true,prompt:'SECRET',
      model:'SECRET_MODEL',reasoning_type:'SECRET_TYPE',error_class:'SECRET_ERROR',duration_ms:'SECRET_DURATION'},
      {schema_version:2,observed_at:'2026-09-01T00:00:00Z'}, {schema_version:1,observed_at:'2026-10-01T00:00:00Z',task_hash:'old'}].map(JSON.stringify).join('\n'));
    assert.deepEqual(purgeMetricTraces(file,{nowMs}),{removed:2,kept:1});
    const content=fs.readFileSync(file,'utf8');assert.ok(!content.includes('SECRET'));assert.ok(!content.includes('task_hash'));
    const row=JSON.parse(content);assert.equal(row.model,'unclassified');assert.equal(row.error_class,'EXECUTION_FAILED');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
