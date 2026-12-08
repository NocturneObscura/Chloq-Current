import {installRegularModelStats} from './fixtures/regular-model-stats.mjs';
import {installRuntimeAuthFixture} from './fixtures/runtime-auth-fixture.mjs';
import test, {before,after} from 'node:test';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateLocalChat } from '../backend/localRuntime.js';
import { capacityLedger } from '../backend/capacityLedger.js';
import { validateDecomposition } from '../backend/decompositionValidator.js';
import {getModelStatus} from '../backend/modelRegistry.js';
import {processIdentity} from '../backend/processIdentity.js';
const jsonResponse=data=>new Response(JSON.stringify(data));
const nativeExecFile=childProcess.execFile;
import {installHardwareFixture} from './fixtures/hardware-fixture.mjs';
let hardwareFixture,terminateFixture;
const fixturePid=99999998;
before(()=>{
  hardwareFixture=installHardwareFixture();
  childProcess.execFile=(file,args,options,callback)=>{
    if(file==='/usr/bin/python3'&&args.some(arg=>String(arg).endsWith('/stop_owned_runtime.py'))&&terminateFixture){
      const identity=JSON.parse(args.at(-1));assert.equal(identity.pid,fixturePid);
      const confirmed=terminateFixture(identity);
      queueMicrotask(()=>callback(confirmed?null:Error('Synthetic unconfirmed cleanup'),JSON.stringify({confirmed}),confirmed?'':'RUNTIME_TERMINATION_UNCONFIRMED'));return;
    }
    throw Error('Native launcher forbidden in synthetic runtime tests');
  };
  syncBuiltinESMExports();
});
after(()=>{hardwareFixture.restore();childProcess.execFile=nativeExecFile;syncBuiltinESMExports();});
const contextResponse=url=>String(url).endsWith('/apply-template')?jsonResponse({prompt:'fixed formatted fixture'})
  :String(url).endsWith('/tokenize')?jsonResponse({tokens:[1,2,3]})
  :String(url).endsWith('/props')?jsonResponse({default_generation_settings:{n_ctx:4096}}):null;

test('synthetic native transport holds its reservation until completion and serializes independent callers',{timeout:20000}, async () => {
  const originalRead = fs.readFileSync;
  const originalExists = fs.existsSync, originalStat = fs.statSync;
  const restoreModelStats=installRegularModelStats();
  fs.existsSync = function(file) { return String(file).endsWith('.gguf') || originalExists.call(this, file); };
  fs.statSync = function(file, ...args) { return String(file).endsWith('.gguf') ? { size: 2000000000 } : originalStat.call(this, file, ...args); };
  const originalFetch = globalThis.fetch;
  const originalRealpath=fs.realpathSync,originalKill=process.kill;
  const status=getModelStatus(),ownedIdentity={...processIdentity(process.pid),pid:fixturePid};
  let ownedMode=true,stopped=false;
  terminateFixture=()=>{stopped=true;return true;};
  fs.realpathSync=(file,...args)=>ownedMode&&[status.runtime.executable,`/proc/${fixturePid}/exe`].includes(String(file))
    ?originalRealpath(`/proc/${process.pid}/exe`):originalRealpath(file,...args);
  process.kill=(pid,signal)=>{
    assert.equal(ownedMode,true);assert.equal(pid,process.pid);assert.equal(signal,'SIGTERM');
    stopped=true;return true; // Never signal the actual test worker.
  };
  let calls = 0, releaseFirst, started, temperature = '45000', availableKb = 12288000;
  const firstStarted = new Promise(resolve => { started = resolve; });
  const firstResponse = new Promise(resolve => { releaseFirst = resolve; });
  fs.readFileSync = function(file, ...args) {
    const name = String(file);
    if (name === '/proc/meminfo') return `MemTotal: 16384000 kB\nMemAvailable: ${availableKb} kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n`;
    if (/\/temp\d+_input$/.test(name)) return temperature;
    if (name.endsWith('/logs/llama-server.pid')) {
      if(ownedMode)return String(fixturePid);throw new Error('No owned process in isolated test');
    }
    if(ownedMode&&name.endsWith('/logs/llama-server.pid.identity'))return JSON.stringify(ownedIdentity);
    if(ownedMode&&name===`/proc/${fixturePid}/cmdline`)return [status.runtime.executable,'serve','--model',status.tiers['3B'].path,
      '--ctx-size','4096','--batch-size','2048','--ubatch-size','512','--cache-type-k','f16','--cache-type-v','f16','--threads','6','--log-disable'].join('\0');
    if(ownedMode&&name===`/proc/${fixturePid}/stat`)
      return stopped?originalRead.call(this,`/proc/${process.pid}/stat`,...args).replace(/^(\d+ \(.*\)) \S/,'$1 Z'):originalRead.call(this,`/proc/${process.pid}/stat`,...args);
    return originalRead.call(this, file, ...args);
  };
  globalThis.fetch = async (url, options) => {
    const context=contextResponse(url);if(context)return context;
    if (String(url).endsWith('/health')) return { ok: true };
    if (String(url).endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'smollm3-3b' }] });
    if (String(url).endsWith('/v1/chat/completions')) {
      calls++;
      assert.equal(JSON.parse(options.body).model, 'smollm3-3b');
      if (calls === 1) { started(); return firstResponse; }
      return jsonResponse({ choices: [{ message: { content: 'second answer' }, finish_reason: 'length' }],
        timings:{prompt_n:10,prompt_ms:100,predicted_n:2,predicted_ms:50,
          prompt_per_second:100,predicted_per_second:20,prompt:'UNEXPECTED_CONTENT'} });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  const authFixture=installRuntimeAuthFixture();
  try {
    const first = generateLocalChat({ tier: '3B', messages: [{ role: 'user', content: 'first' }] });
    await firstStarted;
    assert.equal(capacityLedger.reservedRamMb, 600);
    const second = generateLocalChat({ tier: '3B', messages: [{ role: 'user', content: 'second' }],returnMetadata:true });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(calls, 1);
    assert.equal(capacityLedger.reservedRamMb, 600, 'pending inference must retain its RAM reservation');
    releaseFirst(jsonResponse({ choices: [{ message: { content: 'first answer' },finish_reason:'stop' }] }));
    const answers=await Promise.all([first,second]);
    assert.equal(answers[0],'first answer');
    assert.equal(answers[1].content,'second answer');
    assert.equal(answers[1].timings.predicted_per_second,20);
    assert.deepEqual(answers[1].completion, { finishReason: 'length', outputCapped: true, verificationVerdict: 'unverified' });
    assert.ok(!JSON.stringify(answers[1]).includes('UNEXPECTED_CONTENT'));
    assert.equal(capacityLedger.reservedRamMb, 0);
    await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed cap fixture'}]}),/Local response incomplete: length/);
    assert.equal(capacityLedger.reservedRamMb,0,'incomplete plain-text results release reservations');
    availableKb = 1228800;
    await assert.rejects(generateLocalChat({ tier: '3B', messages: [{ role: 'user', content: 'memory pressure' }] }), /needs about.*memory boost/);
    assert.equal(calls, 3, 'low-memory warm runtime must not receive inference');
    assert.equal(capacityLedger.reservedRamMb, 0);
    availableKb = 12288000;
    hardwareFixture.counters.set('/sys/fs/cgroup/memory.max',String(8192*1024**2));
    hardwareFixture.counters.set('/sys/fs/cgroup/memory.current',String(6800*1024**2));
    await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'cgroup pressure'}]}),/needs about.*memory boost/);
    assert.equal(calls,3,'high host RAM must not bypass cgroup pressure');
    assert.equal(capacityLedger.reservedRamMb,0);
    hardwareFixture.counters.set('/sys/fs/cgroup/memory.max','max');
    ownedMode=true;
    globalThis.fetch = async (url, options) => {
      const context=contextResponse(url);if(context)return context;
      if (String(url).endsWith('/health')) return { ok: true };
      if (String(url).endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'smollm3-3b' }] });
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
    };
    await assert.rejects(generateLocalChat({ tier: '3B', messages: [{ role: 'user', content: 'deadline' }], timeoutMs: 20 }), /deadline exceeded/);
    assert.equal(capacityLedger.reservedRamMb, 0, 'timeouts release reservations');
    globalThis.fetch = async (url, options) => {
      const context=contextResponse(url);if(context)return context;
      if (String(url).endsWith('/health')) return { ok: true };
      if (String(url).endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'smollm3-3b' }] });
      temperature = '85000';
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
    };
    await assert.rejects(generateLocalChat({ tier: '3B', messages: [{ role: 'user', content: 'thermal transition' }], timeoutMs: 8000 }), /temperature.*85.*85|thermal/i);
    assert.equal(capacityLedger.reservedRamMb, 0, 'mid-inference overheating releases reservations');
    temperature = '45000';
    globalThis.fetch = async url => {
      const context=contextResponse(url);if(context)return context;
      if (String(url).endsWith('/health')) return { ok: true };
      if (String(url).endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'smollm3-3b' }] });
      return jsonResponse({ choices: [{ message: { content: JSON.stringify({ valid: true, confidence: 'invalid', issues: [] }) },finish_reason:'stop' }] });
    };
    const validated = await validateDecomposition({ tasks: [{ id: 1, description: 'x', complexity: 20, depends_on: [] }] }, 'x', false);
    assert.equal(validated.confidence, null, 'structural fallback cannot invent semantic confidence');
    assert.equal(validated.validation_source,'structural');
    assert.equal(validated.semantic_verdict,'unverified');
    globalThis.fetch = async url => {
      const context=contextResponse(url);if(context)return context;
      if (String(url).endsWith('/health')) return { ok: true };
      if (String(url).endsWith('/v1/models')) return jsonResponse({ data: [{ id: 'smollm3-3b' }] });
      return jsonResponse({ choices: [{ message: { content: '' },finish_reason:'stop' }] });
    };
    await assert.rejects(generateLocalChat({ tier: '3B', messages: [{ role: 'user', content: 'empty' }] }), /no answer/);
    assert.equal(capacityLedger.reservedRamMb, 0);
    let cancelled=false;
    globalThis.fetch=async url=>{
      const context=contextResponse(url);if(context)return context;
      if(String(url).endsWith('/health'))return {ok:true};
      if(String(url).endsWith('/v1/models'))return jsonResponse({data:[{id:'smollm3-3b'}]});
      return new Response(new ReadableStream({
        start(controller){controller.enqueue(new Uint8Array(2*1024*1024+1));},
        cancel(){cancelled=true;}
      }));
    };
    await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed oversized fixture'}]}),/RESPONSE_SIZE_LIMIT/);
    assert.equal(cancelled,true);assert.equal(capacityLedger.reservedRamMb,0);
    let stalledStream,bodyCancelled=false;
    globalThis.fetch=async url=>contextResponse(url)??(String(url).endsWith('/health')?{ok:true}
      :String(url).endsWith('/v1/models')?jsonResponse({data:[{id:'smollm3-3b'}]})
      :new Response(new ReadableStream({start(stream){stalledStream=stream;stream.enqueue(new TextEncoder().encode('{'));},
        cancel(){bodyCancelled=true;}})));
    const stalledRequest=generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed stalled body'}],timeoutMs:20})
      .then(()=>({status:'unexpected_success'}),error=>({status:'rejected',error:error.message}));
    while(!stalledStream)await new Promise(resolve=>setTimeout(resolve,5));
    let rescueTimer;
    const stalledOutcome=await Promise.race([stalledRequest,new Promise(resolve=>{
      rescueTimer=setTimeout(()=>resolve({status:'stalled'}),200);
    })]);
    clearTimeout(rescueTimer);
    // Rescue the synthetic broken stream so a failed regression cannot leak work.
    if(stalledOutcome.status==='stalled')stalledStream.error(new Error('synthetic stream rescue'));
    await stalledRequest;
    assert.equal(stalledOutcome.status,'rejected','a response body stall must obey the inference deadline');
    assert.match(stalledOutcome.error,/deadline exceeded/);
    assert.equal(bodyCancelled,true);assert.equal(capacityLedger.reservedRamMb,0);
    globalThis.fetch=async url=>contextResponse(url)??(String(url).endsWith('/health')?{ok:true}
      :String(url).endsWith('/v1/models')?jsonResponse({data:[{id:'smollm3-3b'}]})
      :{ok:true,json:async()=>{throw new Error('Unbounded JSON fallback must not run');}});
    await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed missing stream fixture'}]}),/BOUNDED_RESPONSE_STREAM_UNAVAILABLE/);
    assert.equal(capacityLedger.reservedRamMb,0);
    let generated=0,templateChecked=false;
    globalThis.fetch=async(url,options)=>{
      if(String(url).endsWith('/apply-template')){
        assert.deepEqual(JSON.parse(options.body).chat_template_kwargs,{enable_thinking:false});templateChecked=true;
        return contextResponse(url);
      }
      if(String(url).endsWith('/tokenize'))return jsonResponse({tokens:Array(4090).fill(1)});
      if(String(url).endsWith('/v1/chat/completions'))generated++;
      return contextResponse(url)??(String(url).endsWith('/health')?{ok:true}:jsonResponse({data:[{id:'smollm3-3b'}]}));
    };
    await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed overflow fixture'}],maxTokens:64}),/exceeds runtime context/);
    assert.equal(templateChecked,true);assert.equal(generated,0);assert.equal(capacityLedger.reservedRamMb,0);
    let inventoryCancelled=false;
    const inventoryController=new AbortController();
    let inventoryTimer;
    globalThis.fetch=async url=>String(url).endsWith('/health')?{ok:true}:
      new Response(new ReadableStream({start(stream){stream.enqueue(new TextEncoder().encode('{'));
        inventoryTimer=setTimeout(()=>inventoryController.abort(new Error('fixed inventory cancellation')),30);},cancel(){inventoryCancelled=true;}}));
    try{
      await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed inventory fixture'}],signal:inventoryController.signal}),/fixed inventory cancellation/);
      assert.equal(inventoryCancelled,true);assert.equal(capacityLedger.reservedRamMb,0);
    }finally{clearTimeout(inventoryTimer);}
    globalThis.fetch=()=>{throw new Error('Invalid input must not reach runtime');};
    await assert.rejects(generateLocalChat({tier:'3B',messages:[{role:'user',content:'é'.repeat(32769)}]}),/CONTEXT_INPUT_SIZE_LIMIT/);
    assert.equal(capacityLedger.reservedRamMb,0);
  } finally { authFixture.restore();restoreModelStats();terminateFixture=null;fs.readFileSync = originalRead; fs.existsSync = originalExists; fs.statSync = originalStat;
    fs.realpathSync=originalRealpath;process.kill=originalKill;globalThis.fetch = originalFetch; }
});

for(const {owned,unknown=false,recovery='zombie'} of [{owned:false},{owned:true},{owned:false,unknown:true},
  {owned:true,recovery:'reaped'},{owned:true,recovery:'changed-owner-file'}])test(owned?`unconfirmed owned cleanup retains capacity and verifies original recovery (${recovery})`:`unowned listener refuses before prompt or reservation (unknown completion ${unknown})`,{timeout:10000},async()=>{
  const {generateLocalChat:generate,releaseIdleLocalRuntime:releaseIdle}=await import(`../backend/localRuntime.js?cleanup-regression-${owned}-${unknown}-${recovery}`);
  const read=fs.readFileSync,exists=fs.existsSync,stat=fs.statSync,fetch=globalThis.fetch;
  const restoreModelStats=installRegularModelStats();
  const realpath=fs.realpathSync,kill=process.kill;
  const status=getModelStatus(),identity={...processIdentity(process.pid),pid:fixturePid};
  const before=new Set(capacityLedger.snapshot().reservations.map(item=>item.id));
  let posts=0,serverActive=false,started,signaled=false,recovering=false;
  const dispatched=new Promise(resolve=>{started=resolve;});
  fs.existsSync=file=>String(file).endsWith('.gguf')||exists(file);
  fs.statSync=(file,...args)=>String(file).endsWith('.gguf')?{size:2000000000}:stat(file,...args);
  fs.realpathSync=(file,...args)=>owned&&[status.runtime.executable,`/proc/${fixturePid}/exe`].includes(String(file))
    ?realpath(`/proc/${process.pid}/exe`):realpath(file,...args);
  process.kill=(pid,signal)=>{assert.equal(owned,true);assert.equal(pid,process.pid);
    assert.equal(signal,'SIGTERM');signaled=true;return true;};
  fs.readFileSync=(file,...args)=>{
    const name=String(file);
    if(name==='/proc/meminfo')return 'MemTotal: 16384000 kB\nMemAvailable: 12288000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n';
    if(/\/temp\d+_input$/.test(name))return '45000';
    if(name.endsWith('/logs/llama-server.pid')){
      if(recovering&&recovery==='reaped')throw Object.assign(Error('Fixed reaped owner'),{code:'ENOENT'});
      if(recovering&&recovery==='changed-owner-file')return String(process.pid+123);
      if(owned)return String(fixturePid);throw Error('Fixed unowned runtime fixture');
    }
    if(owned&&name.endsWith('/logs/llama-server.pid.identity'))return JSON.stringify(identity);
    if(owned&&name===`/proc/${fixturePid}/cmdline`)return [status.runtime.executable,'serve','--model',status.tiers['3B'].path,
      '--ctx-size','4096','--batch-size','2048','--ubatch-size','512','--cache-type-k','f16','--cache-type-v','f16','--threads','6','--log-disable'].join('\0');
    if(owned&&signaled&&name===`/proc/${fixturePid}/stat`){
      if(recovering&&recovery==='reaped')throw Object.assign(Error('Fixed reaped child'),{code:'ENOENT'});
      if(recovering)return read(`/proc/${process.pid}/stat`,...args).replace(/^(\d+ \(.*\)) \S/,'$1 Z');
      throw Object.assign(Error('Fixed unavailable post-TERM observation'),{code:'EACCES'});
    }
    if(owned&&name===`/proc/${fixturePid}/stat`)return read(`/proc/${process.pid}/stat`,...args);
    return read(file,...args);
  };
  terminateFixture=()=>{signaled=true;return recovering;};
  const authFixture=installRuntimeAuthFixture();
  globalThis.fetch=async(url,options)=>contextResponse(url)??(String(url).endsWith('/health')?{ok:true}
    :String(url).endsWith('/v1/models')?jsonResponse({data:[{id:'smollm3-3b'}]})
    :new Promise((resolve,reject)=>{posts++;serverActive=true;started();
      if(unknown)return resolve(jsonResponse({choices:[{message:{content:'fixed unknown completion'}}]}));
      options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});}));
  try {
    if(!owned){await assert.rejects(generate({tier:'3B',messages:[{role:'user',content:'PUBLIC unowned refusal'}]}),/owned runtime/i);assert.equal(posts,0);assert.equal(capacityLedger.reservedRamMb,0);return;}
    const first=generate({tier:'3B',messages:[{role:'user',content:'fixed cancellation fixture'}],timeoutMs:20,returnMetadata:unknown});
    const outcome=first.then(()=>null,error=>error);
    await dispatched;
    const next=generate({tier:'3B',messages:[{role:'user',content:'fixed queued fixture'}],timeoutMs:20});
    const nextOutcome=next.then(()=>null,error=>error);
    assert.ok(await outcome);
    assert.ok(await nextOutcome);
    assert.equal(serverActive,true,'client abort is not server-side termination');
    assert.equal(signaled,owned,'only the verified owned fixture may receive a simulated signal');
    assert.equal(posts,1,'unconfirmed cleanup must not advance native generation');
    assert.equal(capacityLedger.reservedRamMb,600,'uncertain native work retains its reservation');
    await assert.rejects(releaseIdle(),/cleanup.*unconfirmed/i);
    assert.equal(capacityLedger.reservedRamMb,600);
    if(owned){
      recovering=true;serverActive=false;
      assert.equal(await releaseIdle(),true,'only confirmed owned exit clears quarantine');
      assert.equal(capacityLedger.reservedRamMb,0);
      signaled=false;recovering=false;
      globalThis.fetch=async url=>contextResponse(url)??(String(url).endsWith('/health')?{ok:true}
        :String(url).endsWith('/v1/models')?jsonResponse({data:[{id:'smollm3-3b'}]})
        :jsonResponse({choices:[{message:{content:'fixed recovered answer'},finish_reason:'stop'}]}));
      assert.equal(await generate({tier:'3B',messages:[{role:'user',content:'fixed recovery fixture'}]}),'fixed recovered answer');
      assert.equal(capacityLedger.reservedRamMb,0);
    }
  } finally {
    authFixture.restore();restoreModelStats();terminateFixture=null;
    // Synthetic bookkeeping only, not a production cleanup bypass.
    serverActive=false;
    for(const item of capacityLedger.snapshot().reservations)if(!before.has(item.id))capacityLedger.release(item.id);
    fs.readFileSync=read;fs.existsSync=exists;fs.statSync=stat;fs.realpathSync=realpath;process.kill=kill;globalThis.fetch=fetch;
  }
});
