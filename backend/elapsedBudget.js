import fs from 'node:fs';

function bootMilliseconds() {
  try {
    const text=fs.readFileSync('/proc/uptime','utf8').trim();
    if(!/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(text))return NaN;
    return Number(text.split(/\s+/)[0])*1000;
  } catch {return NaN;}
}

// On Fedora use suspend-inclusive kernel uptime AND the finer monotonic clock.
// Read failures/clock regressions fail closed. No adjustable Date.now deadline.
export function elapsedBudget(timeoutMs,{monotonic=()=>performance.now(),
  boot=bootMilliseconds,platform=process.platform}={}) {
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>180000)throw new Error('INVALID_ELAPSED_BUDGET');
  const startMono=monotonic(),startBoot=platform==='linux'?boot():startMono;
  let previousMono=startMono,previousBoot=startBoot,invalid=!Number.isFinite(startMono)||!Number.isFinite(startBoot);
  return Object.freeze({status(){
    let mono,uptime;
    try {mono=monotonic();uptime=platform==='linux'?boot():mono;}catch{invalid=true;}
    if(!Number.isFinite(mono)||!Number.isFinite(uptime)||mono<previousMono||uptime<previousBoot)invalid=true;
    previousMono=mono;previousBoot=uptime;
    if(invalid)return {remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'};
    const remainingMs=Math.max(0,timeoutMs-Math.max(mono-startMono,uptime-startBoot));
    return {remainingMs,error:remainingMs===0?'REQUEST_DEADLINE_EXCEEDED':null};
  }});
}
