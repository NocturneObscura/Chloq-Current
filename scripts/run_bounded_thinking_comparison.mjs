import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {laptopReasoningCases} from '../tests/fixtures/laptop-reasoning-cases.mjs';

// One closed public developmental comparison, not a background automation.
const mode=process.argv[2];
if(process.argv.length!==3||!['--check','--run'].includes(mode))throw Error('Use --check or --run');
const hash='51af217c4ddb876a62350a6926732c9bf848b73f4dacead8fa3e0a12e792b7f9';
if(crypto.createHash('sha256').update(JSON.stringify(laptopReasoningCases)).digest('hex')!==hash)
  throw Error('Frozen reasoning cases changed');
const root=fileURLToPath(new URL('..',import.meta.url));
const deadline=Date.parse('2026-10-04T21:10:37Z');
const boot=()=>Number(fs.readFileSync('/proc/uptime','utf8').split(' ')[0])*1000;
const initialBoot=boot(),initialMono=performance.now(),initialRemaining=deadline-Date.now();
if(!Number.isFinite(initialBoot)||initialBoot<0||!Number.isFinite(initialMono)||!Number.isFinite(initialRemaining))
  throw Error('Study clock unavailable');
const remaining=()=>{
  const currentBoot=boot(),currentMono=performance.now();
  if(!Number.isFinite(currentBoot)||currentBoot<initialBoot||currentMono<initialMono)return 0;
  return Math.min(deadline-Date.now(),initialRemaining-Math.max(currentBoot-initialBoot,currentMono-initialMono));
};
const order=Array.from({length:50},(_,i)=>49-i).flatMap(index=>
  (index%2===0?['control','on']:['on','control']).map(arm=>({index,arm})));
if(mode==='--check'){
  console.log(JSON.stringify({caseHash:hash,trials:order.length,remainingMs:remaining(),
    admissibility:'Each isolated child must independently pass current admission',promotion:false}));
  process.exit(remaining()>182000?0:2);
}
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-thinking-comparison-'));
let child=null,interrupted=false,executed=0;
const interrupt=()=>{interrupted=true;child?.kill('SIGTERM');};
process.on('SIGTERM',interrupt);process.on('SIGINT',interrupt);
console.log(JSON.stringify({phase:'batch_start',directory,caseHash:hash,deadline,
  order:order.map(x=>({...x,index:x.index+1})),scope:'Previously used developmental cases, not fresh holdout'}));
try {
  for(const {index,arm} of order){
    if(interrupted||remaining()<=182000)break;
    let bytes=0,errorOutput='';const chunks=[];
    const running=spawn(process.execPath,['scripts/isolated_9b_trial.mjs','--run','QWEN17','--cap=1024',
      `--case=${index+1}`,`--thinking=${arm}`],{cwd:root,stdio:['ignore','pipe','pipe']});
    child=running;
    running.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes>4*1024*1024){interrupt();return;}chunks.push(chunk);});
    running.stderr.on('data',chunk=>{errorOutput=(errorOutput+chunk).slice(-4096);});
    const code=await new Promise((resolve,reject)=>{running.once('error',reject);running.once('close',resolve);});child=null;
    const raw=Buffer.concat(chunks),file=path.join(directory,`case-${arm}-${index+1}.jsonl`);
    fs.writeFileSync(file,raw,{mode:0o600});
    const rows=raw.toString().trim().split('\n').filter(Boolean).map(JSON.parse);
    const preflight=rows.find(x=>x.phase==='preflight'),result=rows.find(x=>x.phase==='result');
    if(preflight?.caseId!==laptopReasoningCases[index].id)throw Error('Fixture identity mismatch');
    executed++;
    console.log(JSON.stringify({phase:'case',index:index+1,arm,id:preflight.caseId,code,preflight,
      rawSha256:crypto.createHash('sha256').update(raw).digest('hex'),completed:result?.completed??false,
      output:result?.parsedAnswer??null,totalMs:result?.totalMs??null,safety:result?.safety??null,
      availableLowMiB:result?.availableLowMiB??null,temperatureHighC:result?.temperatureHighC??null,
      runtimePerf:result?.runtimePerf??null,outputCapReached:result?.outputCapReached??null,
      diagnosticErrors:result?.diagnosticErrors??null,review:'pending_rubric_review'}));
    if(!preflight.admitted||!result||result.safety||result.runtimeSafety||interrupted
      ||/cleanup|compatibility|sampler init|unsupported argument/i.test(errorOutput))break;
    // Wrong/capped answers count; no extra samples, reruns or output-driven edits.
  }
}finally{process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);}
console.log(JSON.stringify({phase:'batch_end',executed,complete:executed===100&&!interrupted,
  interrupted,remainingMs:remaining(),rawDirectory:directory,promotion:false}));
if(executed!==100||interrupted)process.exitCode=2;
