import {assertOutboundAllowed,isOfflineExecution} from './outboundPolicy.js';
import {getModelRegistry,preferredTierForTask} from './modelRegistry.js';
import {routeTask} from './routingAlgorithm.js';
import {localFallbackEligibility} from './fallbackPolicy.js';
import {generateLocalChat} from './localRuntime.js';
import {requestGeminiJson} from './geminiProvider.js';
import {generateNvidiaChat} from './nvidiaProvider.js';
import {isPrivateExecution,resolvePrivacy} from './privacyBoundary.js';
import {assertRequestBudget} from './requestCancellation.js';
import {elapsedBudget} from './elapsedBudget.js';
import {assertProjectMemoryCurrent,assertProjectMemoryOutboundAllowed,projectMemoryMessages,isProjectMemoryExecution} from './projectMemoryContext.js';

const taskTypes=new Set(['summarization','formatting','extraction','simple_qa',
  'translation','simple_code','list_generation','research_lookup','prediction',
  'live_data','complex_math','complex_coding','creative_long','deep_comparison',
  'complex_reasoning','reasoning','general','current_events']);
const blocked=reason=>Object.assign(new Error(`Model invocation blocked: ${reason}`),
  {code:'MODEL_INVOCATION_BLOCKED',status:503});
const requireNativeProvider=registry=>{
  if(registry.runtime?.provider!=='llama.cpp')throw blocked('local provider lacks native safety supervision');
};

// Task policy is distinct from runtime resource admission. Resolve implicit
// workers by the same preferred-tier heuristic as planning, never by RAM fit.
export function localWorkerModel(task,registry=getModelRegistry(),{intactOffline=false}={}) {
  requireNativeProvider(registry);
  if(intactOffline&&isOfflineExecution()&&task?.hub==='local'&&task.needs_web===false
    &&task.reasoning_type==='unknown'&&task.complexity===null&&!task.imageData
    &&task.selected_model===registry.tiers['3B']?.id) return task.selected_model;
  if(!task||!Number.isFinite(task.complexity)||task.complexity<0||task.complexity>100
    ||!taskTypes.has(task.reasoning_type)||typeof task.needs_web!=='boolean'
    ||(task.hub_hint!=null&&!['local','cloud'].includes(task.hub_hint)))throw blocked('unknown task requirements');
  if(routeTask(task,1,Boolean(task.imageData),{allow9B:task.allow9B===true})!=='local')
    throw blocked('task requires cloud policy');
  const preferred=preferredTierForTask(task);
  if(preferred==='9B'&&task.allow9B!==true)throw blocked('9B requires explicit opt-in');
  const model=task.selected_model??registry.tiers[preferred]?.id;
  const tier=Object.keys(registry.tiers).find(t=>registry.tiers[t].id===model);
  // Retain the existing light policy exception, including an explicit3B choice
  // for short work. Neither registry membership nor parameter count proves quality.
  const legacyMicro=preferred==='1B'&&tier==='3B';
  if(!tier||(tier!==preferred&&!legacyMicro))throw blocked('model does not satisfy preferred task policy');
  return model;
}

function localTier({purpose,task,model,tier,intactOffline},registry) {
  const actual=tier??Object.keys(registry.tiers).find(t=>registry.tiers[t].id===model);
  if(!registry.tiers[actual]||(model!=null&&registry.tiers[actual].id!==model))throw blocked('unregistered local identity');
  requireNativeProvider(registry);
  if(isPrivateExecution()) {
    if(purpose!=='private_default')throw blocked('private scope requires private execution purpose');
  }else if(resolvePrivacy(task??{})||purpose==='private_default')throw blocked('private scope is required');
  if(['planner','validator'].includes(purpose)) {
    if(actual!=='3B')throw blocked('planning helpers require3B');
  }else if(purpose==='private_default') {
    if(actual!=='3B'||task?.imageData||task?.needs_web)throw blocked('unsupported private local request');
  }else if(purpose==='web_extractor') {
    localWorkerModel(task,registry);
    if(actual!=='3B'||task.needs_web!==true)throw blocked('web extraction requires declared3B helper');
  }else if(purpose==='cloud_fallback') {
    if(!localFallbackEligibility(task,{registry,modelId:registry.tiers[actual].id}).eligible)
      throw blocked('local fallback requirements not satisfied');
  }else if(purpose==='worker') {
    if(localWorkerModel(task,registry,{intactOffline})!==registry.tiers[actual].id)throw blocked('worker identity changed');
  }else throw blocked('unknown local invocation purpose');
  return actual;
}

// Current application entry point. Raw transports remain trusted low-level test
// and diagnostic surfaces, not an isolation boundary against privileged code.
// Native runtime remains sole owner of admission, ledger and cleanup holds.
export async function invokeModel({provider,purpose,task,model,tier,signal,timeoutMs=120000,intactOffline=false,...options}) {
  assertRequestBudget(signal);
  assertProjectMemoryCurrent();
  if(provider!=='local'){assertProjectMemoryOutboundAllowed();assertOutboundAllowed('cloud');}
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw blocked('invalid bounded invocation budget');
  let local;
  if(provider==='local')local=localTier({purpose,task,model,tier,intactOffline},getModelRegistry());
  else {
    if(!['gemini','nvidia'].includes(provider)||purpose!=='worker')throw blocked('unknown cloud invocation');
    if(isPrivateExecution()||resolvePrivacy(task??{}))throw blocked('cloud execution disabled in private mode');
    if(provider==='nvidia'&&task?.imageData)throw blocked('cloud provider is text-only');
  }
  // Local queue, initialization and inference have independent caps. The
  // original request authority still bounds the complete interaction.
  const invocationMs=provider==='local'?180000:timeoutMs;
  const budget=elapsedBudget(invocationMs),controller=new AbortController();
  const cancel=()=>controller.abort(signal.reason);
  const check=()=>{
    try {
      assertRequestBudget(signal);
      assertProjectMemoryCurrent();
      const status=budget.status();
      if(status.error)throw Object.assign(new Error(status.error),{code:status.error});
    }catch(error){controller.abort(error);}
    controller.signal.throwIfAborted();
  };
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>controller.abort(new Error('Model invocation deadline exceeded')),invocationMs);
  const watcher=setInterval(()=>{try{check();}catch{/* Abort is observed by runtime/transport. */}},Math.min(250,timeoutMs));
  timer.unref?.();watcher.unref?.();
  try {
    check();
    let result;
    if(provider==='local')result=await generateLocalChat({...options,tier:local,signal:controller.signal,
      json:['planner','validator'].includes(purpose)?purpose:Boolean(options.json),
      messages:projectMemoryMessages(options.messages??[...(options.system?[{role:'system',content:options.system}]:[]),{role:'user',content:options.prompt}]),
      maxTokens:options.maxTokens??options.numPredict??1024,
      timeoutMs,checkBudget:check,requirePrivateRuntime:isPrivateExecution()||isProjectMemoryExecution()||options.requirePrivateRuntime===true});
    else if(provider==='gemini')result=await requestGeminiJson({...options,model,signal:controller.signal,timeoutMs,checkBudget:check});
    else result=await generateNvidiaChat({...options,model,signal:controller.signal,timeoutMs,checkBudget:check});
    check();return result;
  }finally{
    clearTimeout(timer);clearInterval(watcher);signal?.removeEventListener('abort',cancel);
    // No ledger release here: caller detachment is not native quiescence.
  }
}
