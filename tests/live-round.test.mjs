import test from 'node:test';
import assert from 'node:assert/strict';
import {runLiveChecks} from '../scripts/lib/live_round.mjs';
test('fixed live round rejects external base and aborted scope before any request',async()=>{
  let calls=0;const fetchFn=async()=>{calls++;throw Error('unexpected');};
  await assert.rejects(runLiveChecks({base:'https://example.invalid/',fetchFn}),/loopback/);
  const c=new AbortController();c.abort();
  await assert.rejects(runLiveChecks({signal:c.signal,fetchFn}),/abort/i);
  assert.equal(calls,0);
});
test('stalled response body stops within inherited small round budget and makes no later requests',async()=>{
  let calls=0,cancelled=false;const rows=[],start=performance.now();
  const result=await runLiveChecks({remainingMs:40,emit:x=>rows.push(x),fetchFn:async()=>{
    calls++;return new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}));
  }});
  assert.equal(calls,1);assert.equal(cancelled,true);assert.equal(result.acceptance,'failed');
  assert.ok(performance.now()-start<1000);assert.equal(result.total,1);
});
test('all8fixed requests retain explicit tool selection and actual executor grading',async()=>{
  let calls=0;const outputs=['2.5 m','120 s','0.05','5.568327996831707','2.718281828459045'];
  const summary=await runLiveChecks({emit:()=>{},fetchFn:async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:3000/api/execute-task');assert.equal(options.redirect,'error');
    const body=JSON.parse(options.body);assert.equal(body.selected_model,'local:structured-tool');
    assert.equal(body.hub,'local');assert.ok(options.signal instanceof AbortSignal);
    const n=calls++;
    return n<5?new Response(JSON.stringify({output:outputs[n],execution_status:'completed',model_used:'local:structured-tool',web_augmented:false})):
      new Response(JSON.stringify({error:n===5?'Structured tools require an explicit self-contained request; conversation constraints cannot be discarded':n===7?'INVALID_CONVERSATION_HISTORY':'Invalid task payload'}),{status:400});
  }});
  assert.equal(calls,8);assert.equal(summary.acceptance,'passed');assert.equal(summary.total,8);
});
