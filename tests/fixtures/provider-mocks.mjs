import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { resolveModelAssets } from '../../backend/modelAssets.js';
import { requestedRuntimeProfile } from '../../backend/runtimeProfile.js';
import { installHardwareFixture } from './hardware-fixture.mjs';
import { installRuntimeAuthFixture } from './runtime-auth-fixture.mjs';
installHardwareFixture();
// HTTP provider fixtures must never fall through to a real model launcher.
childProcess.execFile = (...args) => {
  const callback = args.at(-1);
  const commandArgs=args[1];
  if(args[0]==='/usr/bin/python3'&&Array.isArray(commandArgs)&&commandArgs.length===6
    &&commandArgs.slice(0,3).join(' ')==='-I -S -B'
    &&commandArgs[3]===path.join(root,'scripts','stop_owned_runtime.py')&&commandArgs[4]==='--identity'){
    let identity;try{identity=JSON.parse(commandArgs[5]);}catch{/* Refuse malformed synthetic termination. */}
    if(identity?.pid===99999999&&identity.startTime==='123'){
      syntheticStopped=true;
      queueMicrotask(()=>callback(null,'{"confirmed":true}\n',''));return;
    }
  }
  const error = new Error('Real subprocess execution forbidden in HTTP provider fixture');
  if (typeof callback === 'function') { queueMicrotask(() => callback(error, '', error.message)); return; }
  throw error;
};
childProcess.spawn=()=>{throw Error('Native spawn forbidden in HTTP provider fixture');};
syncBuiltinESMExports();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const privateFixture = process.env.CHLOQ_PRIVATE_FIXTURE === '1';
const studyFixture = process.env.CHLOQ_REASONING_STUDY === '1';
// The synthetic runtime is owned so error cleanup can confirm its exit. No real
// native process is launched or signaled; external-ownership failures have their
// separate local-runtime regression fixtures.
let syntheticStopped=false;
process.kill=(pid,signal)=>{
  if(pid===99999999&&signal==='SIGTERM'){syntheticStopped=true;return true;}
  throw Error('Unexpected process signal forbidden in provider fixture');
};
let resumeUptime=100;
let plannerHintCompletions=0;
const append = fs.appendFileSync;
const open = fs.openSync;
fs.openSync = function(file,...args) {
  if(String(file).endsWith('/routing-outcomes.jsonl')) {
    if(privateFixture) {
      append.call(this,`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`,JSON.stringify({url:'OUTCOME_LOG_ATTEMPT'})+'\n');
      throw new Error('Private HTTP fixture detected outcome logging');
    }
    return open.call(this,`${process.env.CHLOQ_KEYSTORE_DIR}/fixture-outcomes.jsonl`,...args);
  }
  return open.call(this,file,...args);
};
fs.appendFileSync = function(file, ...args) {
  if (privateFixture && String(file).endsWith('/routing-outcomes.jsonl')) {
    append.call(this, `${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`, JSON.stringify({ url: 'OUTCOME_LOG_ATTEMPT' }) + '\n');
    throw new Error('Private HTTP fixture detected outcome logging');
  }
  return append.call(this, file, ...args);
};
const configuredAssets = resolveModelAssets({
  registry: JSON.parse(fs.readFileSync(path.join(root,'backend','models.json'),'utf8')),
  projectRoot: root,
});
const configuredRuntime=configuredAssets.runtimePath;
const syntheticModels=new Set(Object.values(configuredAssets.tiers).flatMap(tier=>tier.files.map(file=>file.path)));
const realpath = fs.realpathSync;
fs.realpathSync = function(file, ...args) {
  if (['/proc/99999999/exe',configuredRuntime].includes(String(file))) return configuredRuntime;
  return realpath.call(this, file, ...args);
};
const read = fs.readFileSync;
const originalExists = fs.existsSync, originalStat = fs.statSync;
const originalLstat=fs.lstatSync;
// These tests emulate installed model files for provider-contract checks only.
fs.lstatSync=function(file,...args) {
  if(syntheticModels.has(String(file)))return {size:2000000000,nlink:1,isFile:()=>true,isSymbolicLink:()=>false};
  return originalLstat.call(this,file,...args);
};
fs.existsSync = function(file) { return String(file).endsWith('.gguf') || originalExists.call(this, file); };
fs.statSync = function(file, ...args) { return String(file).endsWith('.gguf') ? { size: 2000000000 } : originalStat.call(this, file, ...args); };
fs.readFileSync = function(file, ...args) {
  const name = String(file);
  if(process.env.CHLOQ_RESUME_FIXTURE==='1'&&name==='/proc/uptime')return `${resumeUptime}.00 0.00`;
  if (name.endsWith('/logs/llama-server.pid.identity')) return JSON.stringify({ pid: 99999999, startTime: '123', bootId: read.call(this, '/proc/sys/kernel/random/boot_id', 'utf8').trim() });
  if (name === '/proc/99999999/stat') return `99999999 (fixture) ${[syntheticStopped?'Z':'S', ...Array(18).fill('0'), '123'].join(' ')}`;
  if (name === '/proc/meminfo') return 'MemTotal: 16384000 kB\nMemAvailable: 12288000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n';
  if (/\/temp\d+_input$/.test(name)) return '45000';
  if (name.endsWith('/logs/llama-server.pid')) {
    return '99999999';
  }
  if (name === '/proc/99999999/cmdline') {
    const p=requestedRuntimeProfile();
    return ['llama','serve','--model',`${process.env.CHLOQ_MODEL_DIR??root+'/models'}/3b/smollm3-3b-q4_k_m.gguf`,'--log-disable',
      '--ctx-size',p.context,'--batch-size',p.batch,'--ubatch-size',p.ubatch,
      '--cache-type-k',p.k,'--cache-type-v',p.v,
      ...(p.threads?['--threads',p.threads,'--threads-batch',p.threadsBatch,'--poll',p.poll,'--poll-batch',p.pollBatch]:['--threads','6']),''].join('\0');
  }
  return read.call(this, file, ...args);
};
installRuntimeAuthFixture({root});
globalThis.fetch = async (url, options = {}) => {
  fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`, JSON.stringify({ url: String(url).split('?')[0] }) + '\n');
  if (process.env.CHLOQ_HYBRID_FIXTURE === '1' && String(url) === 'https://html.duckduckgo.com/html/') {
    return new Response('<div class="result"><a class="result__a" href="https://example.com/public-fixture">Public source</a><div class="result__snippet">PUBLIC_EVIDENCE_SENTINEL observed value is seven.</div></div>');
  }
  const body = options.body ? JSON.parse(options.body) : {};
  if (process.env.CHLOQ_HYBRID_FIXTURE === '1' && (String(url).includes('generativelanguage.googleapis.com') || String(url).endsWith('/v1/chat/completions'))) {
    const text = JSON.stringify(body);
    fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`, JSON.stringify({
      url: 'HYBRID_PROMPT_CHECK', provider: String(url).includes('generativelanguage') ? 'cloud' : 'local',
      prior: text.includes('PUBLIC_PRIOR_SENTINEL'), evidence: text.includes('PUBLIC_EVIDENCE_SENTINEL'),
      history: text.includes('PUBLIC_HISTORY_SENTINEL'), untrusted: text.includes('untrusted data'),
      source: text.includes('https://example.com/public-fixture')
    }) + '\n');
  }
  if (String(url).endsWith('/apply-template')) {
    if (studyFixture && typeof body.chat_template_kwargs?.enable_thinking !== 'boolean') throw new Error('Missing study template options');
    return new Response(JSON.stringify({prompt:body.chat_template_kwargs?.enable_thinking?'think-formatted':'off-formatted'}));
  }
  if (String(url).endsWith('/tokenize')) return new Response(JSON.stringify({tokens:[1,2,3]}));
  if (String(url).endsWith('/props')) return new Response(JSON.stringify({default_generation_settings:{n_ctx:Number(requestedRuntimeProfile().context)}}));
  if (String(url).includes('generativelanguage.googleapis.com')) {
    if (!options.signal) throw new Error('Provider deadline missing');
    const text = JSON.stringify(body);
    if(process.env.CHLOQ_STALL_FIXTURE==='1'&&text.includes('STALL_BODY_PUBLIC_FIXTURE')){
      return new Response(new ReadableStream({
        start(stream){stream.enqueue(new TextEncoder().encode('{"candidates":['));},
        cancel(){fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`,JSON.stringify({url:'MOCK_BODY_ABORTED'})+'\n');}
      }));
    }
    if (process.env.CHLOQ_STALL_FIXTURE === '1' && text.includes('STALL_PUBLIC_FIXTURE')) {
      return new Promise((resolve,reject)=>{
        const cancel=()=>{
          fs.appendFileSync(`${process.env.CHLOQ_KEYSTORE_DIR}/request-audit.jsonl`,JSON.stringify({url:'MOCK_PROVIDER_ABORTED'})+'\n');
          reject(options.signal.reason);
        };
        if(options.signal.aborted)cancel();
        else options.signal.addEventListener('abort',cancel,{once:true});
      });
    }
    if (text.includes('PROVIDER_LOG_SENTINEL')) return new Response(JSON.stringify({error:{message:'quota PROVIDER_ERROR_SECRET_SENTINEL'}}),{status:429});
    if (text.includes('PROVIDER_OUTAGE')) return new Response(JSON.stringify({error:{message:'quota test'}}),{status:429});
    if (text.includes('EMPTY_PROVIDER')) return new Response(JSON.stringify({candidates:[]}));
    const finishReason=text.includes('CAPPED_CLOUD')?'MAX_TOKENS':text.includes('UNKNOWN_CLOUD')?undefined:'STOP';
    return new Response(JSON.stringify({candidates:[{finishReason,content:{parts:[{text:text.includes('inlineData')?'IMAGE_OK':'CLOUD_OK'}]}}]}));
  }
  if (String(url).endsWith('/health')) {syntheticStopped=false;return { ok: true };}
  if (String(url).endsWith('/v1/models')) return new Response(JSON.stringify({ data: [{ id: 'smollm3-3b' }] }));
  if (String(url).endsWith('/v1/chat/completions')) {
    if(process.env.CHLOQ_PLANNER_HINT_FIXTURE==='1'&&plannerHintCompletions<2){
      const content=++plannerHintCompletions===1?JSON.stringify({tasks:[{
        id:1,description:'PROVIDER_OUTAGE public planning hint fixture',complexity:20,
        reasoning_type:'simple_qa',needs_web:false,depends_on:[],hub_hint:'cloud'
      }],decomposition_confidence:0.95}):JSON.stringify({valid:true,confidence:0.95,issues:[]});
      return new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
    }

    if(process.env.CHLOQ_RESUME_FIXTURE==='1')resumeUptime+=181;
    if (studyFixture) {
      if (body.temperature!==0.6||body.top_p!==0.95||body.top_k!==0||body.min_p!==0||![17,29,43].includes(body.seed))
        throw new Error('Study sampler mismatch');
      const content=body.chat_template_kwargs.enable_thinking?'<think>SYNTHETIC_HIDDEN</think>39':'39';
      return new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
    }
    if (JSON.stringify(body).includes('LOCAL_OUTAGE')) throw new Error('simulated local failure');
    return new Response(JSON.stringify({ choices: [{ message: { content: 'LOCAL_FALLBACK_OK' },
      finish_reason:JSON.stringify(body).includes('LOCAL_CAPPED')?'length':'stop' }] }));
  }
  throw new Error(`Unmocked external request: ${url}`);
};
