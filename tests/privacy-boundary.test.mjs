import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolvePrivacy, createPrivacyToken, withPrivateBoundary, installPrivateFetchGuard, assertPrivateRuntimeEndpoint } from '../backend/privacyBoundary.js';
import { searchWeb } from '../backend/webSearch.js';
import { generateNvidiaChat } from '../backend/nvidiaProvider.js';
import { logRoutingOutcome } from '../backend/outcomeLogger.js';
import { orchestrate } from '../backend/executionOrchestrator.js';

test('private capability cannot downgrade; network guard rejects external destinations and redirects', async () => {
  const token = createPrivacyToken();
  assert.equal(resolvePrivacy({ privacyToken: token, privateMode: false }), true);
  assert.throws(() => resolvePrivacy({ privacyToken: 'unknown' }), /expired or unknown/);
  assert.throws(() => resolvePrivacy({ privateMode: 'false' }), /boolean/);
  assert.equal(resolvePrivacy({ partialInput: '#private source' }), true);
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return { ok: true }; };
  installPrivateFetchGuard();
  try {
    await withPrivateBoundary(async () => {
      for (const url of ['https://example.com', 'http://127.0.0.1:3000/api/keys/list', 'http://127.0.0.1:8080/other', 'http://127.0.0.1:8080/health?secret=x', 'http://localhost:8080/health']) {
        await assert.rejects(fetch(url), /blocked/);
      }
      await fetch('http://127.0.0.1:8080/health');
      assert.equal(calls.length, 1);
      assert.equal(calls[0].options.redirect, 'error');
      await assert.rejects(searchWeb('PRIVATE_SENTINEL'), /disabled/);
      await assert.rejects(generateNvidiaChat({ apiKey: 'test', messages: [] }), /disabled/);
      const append = fs.appendFileSync,open=fs.openSync;
      let traceWrites=0;
      fs.appendFileSync = () => { traceWrites++;throw new Error('Must not log a private outcome'); };
      fs.openSync = () => { traceWrites++;throw new Error('Must not open a private trace'); };
      try { logRoutingOutcome({ description: 'PRIVATE_SENTINEL' });assert.equal(traceWrites,0); }
      finally { fs.appendFileSync = append;fs.openSync=open; }
    });
    await fetch('https://example.com');
    assert.equal(calls.length, 2, 'normal calls remain unaffected');
    assert.throws(() => assertPrivateRuntimeEndpoint('https://example.com'), /requires/);
    const plan = await orchestrate('#private complex task', { mockMode: true });
    assert.equal(plan.metadata.private_mode, true);
    assert.equal(plan.ratio.cloud, 0);
  } finally { globalThis.fetch = original; }
});

test('private context metadata stays loopback-only, path-limited and redirect-disabled',async()=>{
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return {ok:true};};
  installPrivateFetchGuard();
  try {
    await withPrivateBoundary(async()=>{
      for(const route of ['apply-template','tokenize','props']) {
        await fetch(`http://127.0.0.1:8080/${route}`,{method:'POST',body:'fixed synthetic metadata'});
        await assert.rejects(fetch(`http://127.0.0.1:8080/${route}?x=1`),/blocked/);
        await assert.rejects(fetch(`http://127.0.0.1:3000/${route}`),/blocked/);
      }
    });
    assert.equal(calls.length,3);assert.ok(calls.every(c=>c.options.redirect==='error'));
  } finally {globalThis.fetch=original;}
});

test('private fetch validates the normalized destination actually forwarded',async()=>{
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async(input,options)=>{
    const request=new Request(input,options);
    calls.push({url:request.url,redirect:request.redirect,method:request.method,
      header:request.headers.get('x-fixture'),body:request.body?await request.text():null,signal:request.signal});
    return {ok:true};
  };
  installPrivateFetchGuard();
  try {
    await withPrivateBoundary(async()=>{
      const disguised=new Request('https://example.invalid/');
      Object.defineProperty(disguised,'url',{value:'http://127.0.0.1:8080/health'});
      await assert.rejects(fetch(disguised),/blocked/);
      assert.equal(calls.length,0);
      const controller=new AbortController();
      await fetch(new Request('http://127.0.0.1:8080/v1/chat/completions',{
        method:'POST',headers:{'x-fixture':'public'},body:'fixed synthetic body',signal:controller.signal,redirect:'follow'}));
      assert.equal(calls[0].url,'http://127.0.0.1:8080/v1/chat/completions');
      assert.equal(calls[0].redirect,'error');
      assert.equal(calls[0].method,'POST');assert.equal(calls[0].header,'public');
      assert.equal(calls[0].body,'fixed synthetic body');
      controller.abort();assert.equal(calls[0].signal.aborted,true);
      const mutable=new URL('http://127.0.0.1:8080/health');let conversions=0;
      mutable.toString=()=>++conversions===1?'http://127.0.0.1:8080/health':'https://example.invalid/';
      await fetch(mutable);assert.equal(calls[1].url,'http://127.0.0.1:8080/health');
      assert.equal(conversions,1);
    });
  }finally{globalThis.fetch=original;}
});

test('private orchestration observes cancellation after collecting metrics',async()=>{
  const controller=new AbortController(),reason=new Error('fixed synthetic cancellation');
  const pending=orchestrate('#private fixed synthetic cancellation',{signal:controller.signal});
  controller.abort(reason);
  await assert.rejects(pending,error=>error===reason);
});
