import fs from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {memoryTelemetrySnapshot} from '../../backend/memoryTelemetry.js';
import {runLiveChecks} from './live_round.mjs';

const bootMs=()=>{const value=fs.readFileSync('/proc/uptime','utf8').trim().split(/\s+/)[0];return /^\d+(?:\.\d+)?$/.test(value)?Number(value)*1000:NaN;};
// Supervisory study window, not an individual inference/request budget.
export function soakWindow(durationMs,{monotonic=()=>performance.now(),boot=bootMs}={}){
  if(!Number.isInteger(durationMs)||durationMs<1||durationMs>3000000)throw Error('INVALID_SOAK_WINDOW');
  let startMono,startBoot,previousMono,previousBoot,invalid=false;
  try {startMono=previousMono=monotonic();startBoot=previousBoot=boot();}catch{invalid=true;}
  return {status(){
    let mono,uptime;try{mono=monotonic();uptime=boot();}catch{invalid=true;}
    if(![mono,uptime,startMono,startBoot].every(Number.isFinite)||mono<previousMono||uptime<previousBoot)invalid=true;
    previousMono=mono;previousBoot=uptime;
    const remainingMs=invalid?0:Math.max(0,durationMs-Math.max(mono-startMono,uptime-startBoot));
    return {remainingMs,error:invalid?'SOAK_CLOCK_UNAVAILABLE':null};
  }};
}
export async function runLiveSoak(minutes,{base,signal,emit=row=>console.log(JSON.stringify(row)),
  window,runRound=runLiveChecks,sleepFn=sleep,telemetry=memoryTelemetrySnapshot}={}){
  if(!Number.isInteger(minutes)||minutes<1||minutes>50)throw Error('Duration must be1..50 minutes');
  signal?.throwIfAborted();
  window??=soakWindow(minutes*60000);const started=performance.now();let rounds=0,requests=0,failures=0;
  while(true){
    const status=window.status();
    if(signal?.aborted||status.error){failures++;break;}
    if(status.remainingMs<1)break;
    const records=[];
    const summary=await runRound({base,signal,remainingMs:Math.min(90000,Math.floor(status.remainingMs)),emit:row=>records.push(row)});
    rounds++;requests+=summary.total;
    if(summary.acceptance!=='passed')failures++;
    const latencies=records.filter(x=>x.http===200&&x.verdict==='pass'&&Number.isFinite(x.latencyMs)).map(x=>x.latencyMs);
    emit({round:rounds,elapsedMs:Math.round(performance.now()-started),summary,
      successfulToolLatencyMs:latencies.length?{min:Math.min(...latencies),max:Math.max(...latencies),mean:latencies.reduce((a,b)=>a+b,0)/latencies.length}:null,
      telemetry:telemetry(),scope:'Fixed public deterministic HTTP cases, not model reasoning'});
    if(failures)break;
    const remaining=window.status();
    if(remaining.error){failures++;break;}
    if(remaining.remainingMs>0)try{await sleepFn(Math.min(60000,remaining.remainingMs),undefined,{signal});}catch{failures++;break;}
  }
  const summary={summary:true,rounds,requests,failures,elapsedMs:Math.round(performance.now()-started)};
  emit(summary);return summary;
}
