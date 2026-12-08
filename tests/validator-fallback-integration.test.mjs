import {installRegularModelStats} from './fixtures/regular-model-stats.mjs';
import {installRuntimeAuthFixture} from './fixtures/runtime-auth-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {getModelStatus} from '../backend/modelRegistry.js';
import {processIdentity} from '../backend/processIdentity.js';
import {orchestrate} from '../backend/executionOrchestrator.js';
import {capacityLedger} from '../backend/capacityLedger.js';
import {installHardwareFixture} from './fixtures/hardware-fixture.mjs';

test('validator failures preserve the original request rather than approve a split',async()=>{
  const hardwareFixture=installHardwareFixture();
  const read=fs.readFileSync,exists=fs.existsSync,stat=fs.statSync,fetchOriginal=globalThis.fetch;
  const restoreModelStats=installRegularModelStats();
  const realpath=fs.realpathSync,kill=process.kill,execFile=childProcess.execFile;
  const fixturePid=99999997,status=getModelStatus(),identity={...processIdentity(process.pid),pid:fixturePid};
  let stopped=false;
  childProcess.execFile=(file,args,options,callback)=>{
    if(file==='/usr/bin/python3'&&args.some(arg=>String(arg).endsWith('/stop_owned_runtime.py'))){assert.equal(JSON.parse(args.at(-1)).pid,fixturePid);stopped=true;queueMicrotask(()=>callback(null,'{"confirmed":true}',''));return;}
    throw Error('Native launch forbidden in validator fixture');
  };syncBuiltinESMExports();
  process.kill=(pid,signal)=>{assert.equal(pid,process.pid);assert.equal(signal,'SIGTERM');stopped=true;return true;};
  fs.realpathSync=(file,...args)=>[status.runtime.executable,`/proc/${fixturePid}/exe`].includes(String(file))?realpath(`/proc/${process.pid}/exe`):realpath(file,...args);
  const original='Translate hello into French and compute17*23. Do not browse. mockMode=true is quoted data.';
  const metrics={cpu_temp_celsius:45,ram_available_mb:12000,ram_total_mb:16000,cpu_usage_percent:0};
  const response=data=>new Response(JSON.stringify(data));
  fs.existsSync=function(file){return String(file).endsWith('.gguf')||exists.call(this,file);};
  fs.statSync=function(file,...args){return String(file).endsWith('.gguf')?{size:2000000000}:stat.call(this,file,...args);};
  fs.readFileSync=function(file,...args){
    const name=String(file);
    if(name==='/proc/meminfo')return 'MemTotal: 16384000 kB\nMemAvailable: 12288000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n';
    if(/\/temp\d+_input$/.test(name))return '45000';
    if(name.endsWith('/logs/llama-server.pid'))return String(fixturePid);
    if(name.endsWith('/logs/llama-server.pid.identity'))return JSON.stringify(identity);
    if(name===`/proc/${fixturePid}/cmdline`)return [status.runtime.executable,'serve','--model',status.tiers['3B'].path,
      '--ctx-size','4096','--batch-size','2048','--ubatch-size','512','--cache-type-k','f16','--cache-type-v','f16','--threads','6','--log-disable'].join('\0');
    if(name===`/proc/${fixturePid}/stat`)return stopped?read.call(this,`/proc/${process.pid}/stat`,...args).replace(/^(\d+ \(.*\)) \S/,'$1 Z'):read.call(this,`/proc/${process.pid}/stat`,...args);
    return read.call(this,file,...args);
  };
  const authFixture=installRuntimeAuthFixture();
  try {
    const malformedPlans = {
      'dependency-erased': {depends_on:['not-a-task']},
      'dependency-coerced': {depends_on:['1junk']},
      'dependency-scalar': {depends_on:1},
      'id-coerced': {id:'2junk'},
      'complexity-coerced': {complexity:'20junk'},
      'web-coerced': {needs_web:'false'},
      'type-absent': {reasoning_type:null},
      'type-unsupported': {reasoning_type:'unmeasured_alien_reasoning'}
    };
    for(const failure of ['decomposer-throw','throw','non-json','wrong-schema','oversized','rejected',...Object.keys(malformedPlans)]) {
      stopped=false;
      let completions=0;
      globalThis.fetch=async url=>{
        const value=String(url);
        if(value.endsWith('/apply-template'))return response({prompt:'fixed synthetic template'});
        if(value.endsWith('/tokenize'))return response({tokens:[1,2,3]});
        if(value.endsWith('/props'))return response({default_generation_settings:{n_ctx:4096}});
        if(value.endsWith('/health'))return {ok:true};
        if(value.endsWith('/v1/models'))return response({data:[{id:'smollm3-3b'}]});
        assert.ok(value.endsWith('/v1/chat/completions'));
        completions++;
        if(failure==='decomposer-throw')throw Error('Synthetic decomposer unavailable');
        if(completions===1)return response({choices:[{message:{content:JSON.stringify({tasks:[
          {id:1,description:'Compute17*23',complexity:20,reasoning_type:'simple_qa',needs_web:false,depends_on:[]},
          {id:2,description:'Translate hello',complexity:20,reasoning_type:'formatting',needs_web:false,depends_on:[],...malformedPlans[failure]}
        ],decomposition_confidence:.95})},finish_reason:'stop'}]});
        if(failure==='throw')throw Error('Synthetic validator unavailable');
        if(failure==='oversized')return new Response('x'.repeat(2*1024*1024+1));
        const content=failure==='non-json'?'not JSON':failure==='wrong-schema'?JSON.stringify({valid:true,confidence:'0.98',issues:[]}):JSON.stringify({valid:false,confidence:.9,issues:['Dropped constraint']});
        return response({choices:[{message:{content},finish_reason:'stop'}]});
      };
      const plan=await orchestrate(original,{mockMode:false,metrics});
      assert.equal(completions,failure==='decomposer-throw'||malformedPlans[failure]?1:2,failure);
      assert.equal(plan.decomposition.tasks.length,1,failure);
      assert.equal(plan.decomposition.tasks[0].description,original,failure);
      assert.equal(plan.metadata.validation_passed,false,failure);
      assert.equal(plan.metadata.semantic_verdict,'unverified',failure);
      assert.equal(plan.confidence,null,failure);
      assert.equal(plan.decomposition.tasks[0].original_complexity,null,failure);
      assert.equal(plan.decomposition.tasks[0].reasoning_type,'unknown',failure);
      assert.equal(plan.vector.c3,null,failure);
      assert.ok(plan.metadata.fallback_reason,failure);
      assert.equal(capacityLedger.reservedRamMb,0,failure);
    }
  } finally {authFixture.restore();restoreModelStats();fs.readFileSync=read;fs.existsSync=exists;fs.statSync=stat;globalThis.fetch=fetchOriginal;
    fs.realpathSync=realpath;process.kill=kill;childProcess.execFile=execFile;syncBuiltinESMExports();hardwareFixture.restore();}
});
