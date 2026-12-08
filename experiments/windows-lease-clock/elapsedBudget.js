import fs from 'node:fs';

function bootMilliseconds() {
  try {
    const text=fs.readFileSync('/proc/uptime','utf8').trim();
    if(!/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(text))return NaN;
    return Number(text.split(/\s+/)[0])*1000;
  } catch {return NaN;}
}


// Experimental opt-in. Caller supplies exact 100 ns ticks from a trusted
// Windows suspend-inclusive source for this process. Never fall back when
// an explicitly requested native clock is invalid. Keep raw bigint ordering
// before converting a relative delta so sub-ms regressions cannot be rounded away.
function windowsBootMilliseconds(readTicks) {
  let start, last;
  return ()=>{
    try {
      const ticks=readTicks();
      if(typeof ticks!=='bigint'||ticks<0n||ticks>0xffffffffffffffffn||
         (last!==undefined&&ticks<last))return NaN;
      start??=ticks;
      last=ticks;
      const delta=ticks-start;
      return Number(delta/10000n)+Number(delta%10000n)/10000;
    }catch{return NaN;}
  };
}

// On Fedora use suspend-inclusive kernel uptime AND the finer monotonic clock.
// Read failures/clock regressions fail closed. No adjustable Date.now deadline.
export function elapsedBudget(timeoutMs,{monotonic=()=>performance.now(),
  boot=bootMilliseconds,platform=process.platform,windowsInterruptTicks}={}) {
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>180000)throw new Error('INVALID_ELAPSED_BUDGET');
  const suspendClock=platform==='linux'?boot:
    (platform==='win32'&&windowsInterruptTicks!==undefined?windowsBootMilliseconds(windowsInterruptTicks):null);
  const startMono=monotonic(),startBoot=suspendClock?suspendClock():startMono;
  let previousMono=startMono,previousBoot=startBoot,invalid=!Number.isFinite(startMono)||!Number.isFinite(startBoot);
  return Object.freeze({status(){
    let mono,uptime;
    try {mono=monotonic();uptime=suspendClock?suspendClock():mono;}catch{invalid=true;}
    if(!Number.isFinite(mono)||!Number.isFinite(uptime)||mono<previousMono||uptime<previousBoot)invalid=true;
    previousMono=mono;previousBoot=uptime;
    if(invalid)return {remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'};
    const remainingMs=Math.max(0,timeoutMs-Math.max(mono-startMono,uptime-startBoot));
    return {remainingMs,error:remainingMs===0?'REQUEST_DEADLINE_EXCEEDED':null};
  }});
}
