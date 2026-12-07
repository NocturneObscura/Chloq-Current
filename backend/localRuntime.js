import {nativeJsonResponseFormat} from './planningResponse.js';
import {startOwnedRuntime,recoverOwnedStartup} from './runtimeLaunch.js';
import {terminateOwnedRuntime,runtimeTerminationSupport} from './runtimeTermination.js';
import {runtimeAuthorization} from './runtimeAccess.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {modelTierFromCommand} from './modelAssets.js';
import { getModelStatus, modelMemoryAdmission } from './modelRegistry.js';
import { getSystemMetrics } from './hardwareVector.js';
import { hardwareAdmission } from './admission.js';
import { capacityLedger } from './capacityLedger.js';
import { LocalScheduler } from './localScheduler.js';
import { runtimeLoggingIsPrivate } from './runtimePrivacy.js';
import { processIdentity, sameProcess } from './processIdentity.js';
import { runtimeTimings } from './runtimeTimings.js';
import { runtimeCompletion,localResponseContent } from './runtimeCompletion.js';
import { requestedRuntimeProfile, runtimeProfileMatches } from './runtimeProfile.js';
import { probeContext, validateContextInput } from './contextProbe.js';
import { reasoningSettings, studyCompletion, studySafetyAdmission } from './reasoningStudy.js';
import { readBoundedText } from './boundedResponse.js';
import { runtimeOwnerReserveMb } from './runtimeOwnerGuard.js';
import {elapsedBudget} from './elapsedBudget.js';
import {readCgroupMemory,constrainMemory} from './cgroupMemory.js';
import {isPrivateExecution,assertPrivateRuntimeEndpoint} from './privacyBoundary.js';
import {assertProjectMemoryCurrent,assertProjectMemoryPreparedMessages,assertProjectMemoryLocalEndpoint,isProjectMemoryExecution} from './projectMemoryContext.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scheduler = new LocalScheduler({ onIdle: () => stopOwnedRuntime('idle timeout') });
const requestControllers=new Set();
let shuttingDown=false;
let nativeProcessControlChecked=false;
let cleanupUnconfirmed=false;
const heldReservations=new Map();
const cleanupError=()=>Object.assign(new Error('Local runtime cleanup unconfirmed; local work halted'),
  {code:'LOCAL_RUNTIME_CLEANUP_UNCONFIRMED'});
export const localRuntimeBusy = () => scheduler.pending > 0;
export async function shutdownLocalRuntime() {
  shuttingDown=true;
  for(const controller of requestControllers)controller.abort(new Error('Local runtime shutting down'));
  const deadline=performance.now()+45000;
  while(localRuntimeBusy()&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
  if(localRuntimeBusy())throw new Error('Local shutdown cleanup remains pending');
  await releaseIdleLocalRuntime();
  await new Promise(resolve=>setImmediate(resolve));
  return {status:'stopped',pending:scheduler.pending};
}

function memorySnapshot() {
  try {
    const text = fs.readFileSync('/proc/meminfo', 'utf8');
    const value = key => Number(text.match(new RegExp(`^${key}:\\s+(\\d+) kB$`, 'm'))?.[1] || 0) / 1024;
    const effective=constrainMemory({totalMb:value('MemTotal'),availableMb:value('MemAvailable')},readCgroupMemory());
    return { availableMb:effective.availableMb, swapFreeMb:Math.floor(value('SwapFree')) };
  } catch { return { availableMb: null, swapFreeMb: 0 }; }
}

function ownedRuntimeIdentity() {
  const pidFile = path.join(root, 'logs', 'llama-server.pid');
  try {
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    if (!Number.isInteger(pid) || pid <= 1) return null;
    const identity = JSON.parse(fs.readFileSync(`${pidFile}.identity`, 'utf8'));
    if (!sameProcess(identity, processIdentity(pid))) return null;
    const args = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
    const status=getModelStatus();
    const executable = fs.realpathSync(`/proc/${pid}/exe`);
    const configured = fs.realpathSync(status.runtime.executable);
    return executable===configured&&modelTierFromCommand(args,status)!==null?identity:null;
  } catch { return null; }
}
function ownedRuntimePid(){return ownedRuntimeIdentity()?.pid??null;}

async function stopOwnedRuntime(reason,identity=ownedRuntimeIdentity()) {
  if (!identity) return false;
  // The platform adapter retains identity and proves original-process exit.
  // Unknown never permits a replacement runtime or releases held capacity.
  if(!await terminateOwnedRuntime(identity))throw cleanupError();
  return true;
}

export function localRuntimeObservation() {
  const pid = ownedRuntimePid();
  if (!pid) return {status:'unavailable',pid:null,rssMiB:null};
  try {
    const status=fs.readFileSync(`/proc/${pid}/status`,'utf8');
    const raw=status.match(/^VmRSS:\s+(\d+) kB$/m);
    const kb=raw?Number(raw[1]):NaN;
    return {status:Number.isSafeInteger(kb)?'measured':'unavailable',pid,
      rssMiB:Number.isSafeInteger(kb)?kb/1024:null};
  } catch {return {status:'unavailable',pid,rssMiB:null};}
}

export async function releaseIdleLocalRuntime() {
  if (localRuntimeBusy()) throw new Error('Runtime busy; refusing experiment cleanup');
  return scheduler.run(async()=>{
    if(cleanupUnconfirmed){
      for(const [id,identity] of heldReservations){
        if(!(identity.startupRecovery?await recoverOwnedStartup(identity.startupRecovery):await stopOwnedRuntime('explicit quarantined cleanup',identity)))throw cleanupError();
        capacityLedger.release(id);heldReservations.delete(id);
      }
      cleanupUnconfirmed=heldReservations.size>0;
      return true;
    }
    const confirmed=await stopOwnedRuntime('explicit idle experiment cleanup');
    return confirmed;
  },true);
}

export function tierForModel(model = '') {
  const value = String(model).toLowerCase();
  if (value.includes('1b')) return '1B';
  if (value.includes('9b') || value.includes('gemma-2')) return '9B';
  if (value.includes('8b') || value.includes('ministral-3-8')) return '8B';
  if (value.includes('7b') || value.includes('qwen2.5')) return '7B';
  if (value.includes('4b') || value.includes('qwen3-4')) return '4B';
  return '3B';
}

async function healthy(signal,checkBudget,{presenceOnly=false}={}) {
  checkBudget?.();
  signal?.throwIfAborted();
  const { runtime } = getModelStatus();
  const target='http://127.0.0.1:8080/health',options={signal:signal?AbortSignal.any([signal,AbortSignal.timeout(1500)]):AbortSignal.timeout(1500)};
  checkBudget?.();
  return fetch(target,{...options,redirect:'error'})
    .then(response => {signal?.throwIfAborted();return presenceOnly?Boolean(response):response.ok;}).catch(() => {signal?.throwIfAborted();return false;});
}

async function loadedModelMatches(tier, signal,checkBudget) {
  checkBudget?.();
  signal?.throwIfAborted();
  const profile = requestedRuntimeProfile();
  const pid = ownedRuntimePid();
  if (profile.study ? !['3B','4B'].includes(tier) : profile.experimental && tier !== '1B')
    throw new Error('Unsupported tier for experimental runtime profile');
  if (pid) {
    const args = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
    if (!runtimeProfileMatches(args, profile)) return false;
  } else {
    if(await healthy(signal,checkBudget,{presenceOnly:true}))throw new Error('Local execution requires a verified CHLOQ-owned runtime');
    return false;
  }
  if (!(await healthy(signal,checkBudget))) return false;
  const { runtime, tiers } = getModelStatus();
  const inventorySignal=signal ? AbortSignal.any([signal,AbortSignal.timeout(1500)]) : AbortSignal.timeout(1500);
  checkBudget?.();
  const response = await fetch('http://127.0.0.1:8080/v1/models', { signal: inventorySignal,redirect:'error',headers:runtimeAuthorization(ownedRuntimeIdentity()) }).catch(() => {signal?.throwIfAborted();return null;});
  if (!response?.ok) return false;
  const body = await readBoundedText(response, 256 * 1024,{signal:inventorySignal}).then(JSON.parse).catch(() => {signal?.throwIfAborted();return {};});
  signal?.throwIfAborted();
  const model = tiers[tier];
  return (body.data || []).some(item => [model.id, path.basename(model.path), model.path].includes(item.id));
}


async function initializeLocalTier(tier, startupBudget, signal,checkBudget) {
  checkBudget?.();
  signal?.throwIfAborted();
  const status = getModelStatus();
  const model = status.tiers[tier];
  if (!model || model.state !== 'ready') throw new Error(`${tier} model is not ready`);
  if (!fs.existsSync(model.path)) throw new Error(`${tier} model file is missing`);
  const safety = hardwareAdmission(await getSystemMetrics());
  signal?.throwIfAborted();
  if (!safety.admitted) throw new Error(safety.reason);
  // Pre-execution memory maintenance runs inside the serialized queue. Keep a
  // useful warm model only if fresh physical RAM covers request + OS reserve.
  // Unloading it on every request would increase latency, not improve capacity.
  if (await loadedModelMatches(tier, signal,checkBudget)) {
    signal?.throwIfAborted();
    const memory = memorySnapshot();
    if (Number.isFinite(memory.availableMb) && memory.availableMb >= (model.estimatedTaskMb || 600) + 900) return model;
    await stopOwnedRuntime('pre-execution memory pressure');
  }

  // The only processes CHLOQ may terminate are model runtimes it started and
  // verified through its PID file. Releasing the old tier before admission is
  // the safe equivalent of a desktop "memory boost".
  await stopOwnedRuntime(`switching to ${tier}`);
  signal?.throwIfAborted();
  const admission = modelMemoryAdmission(tier, model, memorySnapshot());
  if (!admission.admitted || admission.availableMb < admission.requiredMb+runtimeOwnerReserveMb) {
    throw new Error(`${tier} needs about ${admission.requiredMb+runtimeOwnerReserveMb} MB including owner guard reserve; memory boost found ${admission.availableMb} MB RAM${admission.safeSwapMb ? ` + ${admission.safeSwapMb} MB bounded swap` : ''}`);
  }

  let initializationOwner=null;
  try {
    signal?.throwIfAborted();
    // Foreground supervision retains the launch capability until durable
    // publication; native execution is gated on ownership registration.
    checkBudget?.();
    initializationOwner=await startOwnedRuntime({root,tier,signal,initializationBudget:startupBudget,checkBudget});
    signal?.throwIfAborted();
    while (!startupBudget.status().error) {
      signal?.throwIfAborted();
      if (await loadedModelMatches(tier, signal,checkBudget)) return model;
      const current=await getSystemMetrics();
      const safety=hardwareAdmission(current);
      if(!safety.admitted||current.ram_available_mb<900)throw new Error(safety.reason||'Local initialization crossed the OS RAM reserve');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error(`Timed out starting the ${tier} llama.cpp model`);
  } catch (error) {
    if(error?.cleanupConfirmed===false&&error.startupRecovery){
      cleanupUnconfirmed=true;heldReservations.set(`startup-${Date.now()}`,{startupRecovery:error.startupRecovery});
      throw cleanupError();
    }
    if(initializationOwner){
      try{if(!await stopOwnedRuntime('failed startup',initializationOwner))throw cleanupError();}
      catch{cleanupUnconfirmed=true;heldReservations.set(`startup-${Date.now()}`,initializationOwner);throw cleanupError();}
    }
    throw error;
  }
}

async function ensureLocalTier(tier,timeoutMs,signal,checkBudget) {
  const controller=new AbortController(),budget=elapsedBudget(timeoutMs);
  const fail=()=>controller.abort(new Error('Local initialization deadline exceeded'));
  const timer=setTimeout(fail,timeoutMs);
  const watch=setInterval(()=>{if(budget.status().error)fail();},Math.min(250,timeoutMs));
  const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  try{const result=await initializeLocalTier(tier,budget,combined,checkBudget);if(budget.status().error)fail();combined.throwIfAborted();return result;}
  finally{clearTimeout(timer);clearInterval(watch);}
}

export async function generateLocalChat({ tier, messages, temperature = 0.5, maxTokens = 1024, timeoutMs = 120000, json = false, requirePrivateRuntime = false, signal, returnMetadata = false, reasoningMode, seed = 17, checkBudget, initializationTimeoutMs=90000 }) {
  const responseFormat=nativeJsonResponseFormat(json);
  if(shuttingDown)throw new Error('Local runtime shutting down');
  assertProjectMemoryCurrent();assertProjectMemoryPreparedMessages(messages);
  const callerCheck=checkBudget;
  checkBudget=()=>{assertProjectMemoryCurrent();callerCheck?.();};
  if(isProjectMemoryExecution()) {
    requirePrivateRuntime=true;assertProjectMemoryLocalEndpoint(getModelStatus().runtime.endpoint);
  }
  if(getModelStatus().runtime.endpoint!=='http://127.0.0.1:8080')throw new Error('NATIVE_RUNTIME_ENDPOINT_UNSUPPORTED');
  if(!nativeProcessControlChecked){
    if(!runtimeTerminationSupport().supported)throw new Error('NATIVE_PROCESS_CONTROL_UNAVAILABLE');
    nativeProcessControlChecked=true;
  }
  if(getModelStatus().runtime.provider!=='llama.cpp')throw new Error('Local provider lacks native safety supervision');
  if(isPrivateExecution()){
    requirePrivateRuntime=true;
    assertPrivateRuntimeEndpoint(getModelStatus().runtime.endpoint);
  }
  checkBudget?.();
  if(cleanupUnconfirmed)throw cleanupError();
  const profile = requestedRuntimeProfile();
  const study = reasoningSettings({tier,mode:reasoningMode,seed}, profile.study === true);
  if (profile.study && (!study || !returnMetadata)) throw new Error('Reasoning study requires explicit mode and metadata');
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096 ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 180000
      ||!Number.isInteger(initializationTimeoutMs)||initializationTimeoutMs<1||initializationTimeoutMs>90000)
    throw new Error('Invalid bounded local execution budget');
  validateContextInput(messages,maxTokens);
  const requestController = new AbortController();
  let workStarted=false;
  const wholeBudget=elapsedBudget(180000),queueBudget=elapsedBudget(timeoutMs);
  const checkWhole=()=>{
    if(!workStarted&&queueBudget.status().error)requestController.abort(new Error('Local queue deadline exceeded'));
    const status=wholeBudget.status();
    if(status.error)requestController.abort(new Error(status.error==='REQUEST_CLOCK_UNAVAILABLE'
      ?'Local request clock unavailable':'Local request budget exhausted'));
  };
  requestControllers.add(requestController);
  const requestDeadline = setTimeout(() => requestController.abort(new Error('Local request budget exhausted')), 180000);
  const queueDeadline=setTimeout(()=>{if(!workStarted)requestController.abort(new Error('Local queue deadline exceeded'));},timeoutMs);
  const wholeWatch=setInterval(checkWhole,250);
  checkWhole();
  let studySampling = false;
  const studyMonitor = study ? setInterval(async () => {
    if (studySampling) return;
    studySampling = true;
    try {
      const m = await getSystemMetrics();
      if (!studySafetyAdmission(m))
        requestController.abort(new Error('Reasoning study safety stop'));
    } catch (error) { requestController.abort(error); }
    finally { studySampling = false; }
  }, 500) : null;
  const requestSignal = signal ? AbortSignal.any([signal, requestController.signal]) : requestController.signal;
  signal = requestSignal;
  const clearRequestMonitors = () => {
    requestControllers.delete(requestController);
    clearTimeout(requestDeadline);clearTimeout(queueDeadline);
    clearInterval(wholeWatch);
    if (studyMonitor) clearInterval(studyMonitor);
  };
  try { return await scheduler.run(async () => {
    checkWhole();signal.throwIfAborted();
    workStarted = true;clearTimeout(queueDeadline);
    try {
    checkBudget?.();
    if(cleanupUnconfirmed)throw cleanupError();
    if (study) {
      const before = await getSystemMetrics();
      if (!studySafetyAdmission(before))
        throw new Error('Reasoning study preflight safety stop');
    }
    const model = await ensureLocalTier(tier, initializationTimeoutMs, signal,checkBudget);
    checkWhole();
    signal.throwIfAborted();
    if (requirePrivateRuntime || requestedRuntimeProfile().experimental) {
      const pid = ownedRuntimePid();
      if (!pid) throw new Error('Private execution requires a verified CHLOQ-owned runtime');
      const args = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
      if (!runtimeLoggingIsPrivate(args)) {
        throw new Error('Restart the owned runtime with prompt logging disabled before private execution');
      }
    }
    const runtimeOwner=ownedRuntimeIdentity();
    const authorization=runtimeAuthorization(runtimeOwner);
    const metrics = await getSystemMetrics();
    signal.throwIfAborted();
    const safety = hardwareAdmission(metrics);
    if (!safety.admitted) throw new Error(safety.reason);
    const reservationId = `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    if (!capacityLedger.reserve(reservationId, model.estimatedTaskMb || 600, metrics.ram_available_mb)) {
      throw new Error(`Insufficient RAM for ${tier} request working memory`);
    }

    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason || new Error('Local work cancelled'));
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const deadline = setTimeout(() => controller.abort(new Error('Local inference deadline exceeded')), timeoutMs);
    const inferenceBudget=elapsedBudget(timeoutMs);
    let sampling = false;
    let inferenceDispatched=false,terminationConfirmed=false,cleanupConfirmed=false,inferenceOwner=null;
    const monitor = setInterval(async () => {
      if (sampling) return;
      sampling = true;
      try {
        checkWhole();
        if(inferenceBudget.status().error)controller.abort(new Error('Local inference deadline exceeded'));
        const current = await getSystemMetrics();
        const admission = hardwareAdmission(current);
        if (!admission.admitted || current.ram_available_mb < 900) {
          controller.abort(new Error(admission.reason || 'Local inference crossed the OS RAM reserve'));
        }
      } catch (error) { controller.abort(error); }
      finally { sampling = false; }
    }, 2000);

    try {
      const { runtime } = getModelStatus();
      const profile = requestedRuntimeProfile();
      const template=study?.template??(['3B','4B'].includes(tier)?{enable_thinking:false}:undefined);
      {
        // Ordinary runtimes must reject overflow too; silently truncated inputs
        // are not equivalent to an intact task.
        const context = await probeContext({ messages, maxTokens, signal: controller.signal, template,checkBudget,headers:authorization });
        if (context.contextTokens !== Number(profile.context)) throw new Error('Runtime context does not match requested profile');
        if (!context.fits) throw new Error('Prompt plus capped output exceeds runtime context capacity');
      }
      const requestBody=JSON.stringify({
          model: model.id, messages, temperature, max_tokens: maxTokens, stream: false,
          ...(study ? study.sampler : {}),
          ...(template ? {chat_template_kwargs:template} : {}),
          ...(responseFormat ? { response_format: responseFormat } : {})
        });
      const requestUrl='http://127.0.0.1:8080/v1/chat/completions';
      const requestOptions={method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:requestBody,signal:controller.signal};
      inferenceOwner=ownedRuntimeIdentity();
      if(!sameProcess(runtimeOwner,inferenceOwner))throw Object.assign(new Error('RUNTIME_ACCESS_UNAVAILABLE'),{code:'RUNTIME_ACCESS_UNAVAILABLE'});
      Object.assign(requestOptions.headers,runtimeAuthorization(inferenceOwner));
      checkBudget?.();
      controller.signal.throwIfAborted();
      inferenceDispatched=true;
      const response=await fetch(requestUrl,requestOptions);
      if (!response.ok) throw new Error(`llama.cpp status ${response.status}`);
      const text=await readBoundedText(response,2*1024*1024,{signal:controller.signal});
      checkWhole();
      if(inferenceBudget.status().error)controller.abort(new Error('Local inference deadline exceeded'));
      controller.signal.throwIfAborted();
      checkBudget?.();
      const data = JSON.parse(text);
      terminationConfirmed=runtimeCompletion(data).finishReason!=='unknown';
      if(!terminationConfirmed)throw new Error('Local response termination unconfirmed');
      if (study) return { ...studyCompletion(data, study.mode), timings:runtimeTimings(data),
        completion:runtimeCompletion(data), settings:study };
      const content=localResponseContent(data,{metadata:returnMetadata===true});
      return returnMetadata === true ? {content,timings:runtimeTimings(data),completion:runtimeCompletion(data)} : content;
    } catch (error) {
      // A timed-out HTTP call may leave server-side inference running.
      if(inferenceDispatched&&!terminationConfirmed){
        try {cleanupConfirmed=await stopOwnedRuntime('inference failed or timed out',inferenceOwner);}
        catch {throw cleanupError();}
        if(!cleanupConfirmed)throw cleanupError();
      }
      throw error;
    } finally {
      clearTimeout(deadline);
      clearInterval(monitor);
      signal?.removeEventListener('abort', cancel);
      if(inferenceDispatched&&!terminationConfirmed&&!cleanupConfirmed){
        cleanupUnconfirmed=true;heldReservations.set(reservationId,inferenceOwner);
      }else capacityLedger.release(reservationId);
    }
    } finally { clearRequestMonitors(); }
  }, false, { signal }); }
  // Scheduler cancellation can return before active work has stopped. Keep the
  // safety monitor alive until actual cleanup, not merely caller detachment.
  finally { if (!workStarted) clearRequestMonitors(); }
}
