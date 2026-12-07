import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {appendBoundedMetricTrace,metricTraceLimitBytes} from '../backend/boundedTraceStore.js';

test('metric append is bounded and refuses links without deleting prior data',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-trace-bound-'));
  const file=path.join(directory,'metrics.jsonl'),record='{"success":true}\n';
  try {
    appendBoundedMetricTrace(file,record);
    assert.equal(fs.readFileSync(file,'utf8'),record);
    assert.equal(fs.statSync(file).mode&0o777,0o600);
    fs.truncateSync(file,metricTraceLimitBytes-Buffer.byteLength(record));
    appendBoundedMetricTrace(file,record);
    assert.equal(fs.statSync(file).size,metricTraceLimitBytes);
    assert.throws(()=>appendBoundedMetricTrace(file,record),/TRACE_STORE_SIZE_LIMIT/);
    assert.equal(fs.statSync(file).size,metricTraceLimitBytes);
    const link=path.join(directory,'linked.jsonl');fs.symlinkSync(file,link);
    assert.throws(()=>appendBoundedMetricTrace(link,record));
    fs.unlinkSync(link);fs.linkSync(file,link);
    assert.throws(()=>appendBoundedMetricTrace(link,record),/TRACE_STORE_REQUIRES_REVIEW/);
    assert.equal(fs.statSync(file).size,metricTraceLimitBytes);
    assert.throws(()=>appendBoundedMetricTrace(file,'x'.repeat(2049)),/TRACE_RECORD_LIMIT/);
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});

test('disk-write failure closes its descriptor and leaves earlier records intact',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-trace-full-'));
  const file=path.join(directory,'metrics.jsonl'),append=fs.appendFileSync,close=fs.closeSync;
  let closed=0;
  try {
    appendBoundedMetricTrace(file,'{}\n');
    fs.appendFileSync=()=>{throw Object.assign(new Error('synthetic disk full'),{code:'ENOSPC'});};
    fs.closeSync=descriptor=>{closed++;return close.call(fs,descriptor);};
    assert.throws(()=>appendBoundedMetricTrace(file,'{}\n'),/synthetic disk full/);
    assert.equal(closed,1);assert.equal(fs.readFileSync(file,'utf8'),'{}\n');
  } finally {fs.appendFileSync=append;fs.closeSync=close;fs.rmSync(directory,{recursive:true,force:true});}
});
