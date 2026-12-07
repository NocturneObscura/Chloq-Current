import fs from 'node:fs';
import crypto from 'node:crypto';
import {laptopReasoningCases} from '../tests/fixtures/laptop-reasoning-cases.mjs';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const fixtureHash='51af217c4ddb876a62350a6926732c9bf848b73f4dacead8fa3e0a12e792b7f9';
if(hash(JSON.stringify(laptopReasoningCases))!==fixtureHash)throw Error('Frozen case drift');
const batch=fs.readFileSync('/tmp/chloq-bounded-thinking-comparison-2026-10-04.jsonl','utf8').trim().split('\n').map(JSON.parse);
const review=JSON.parse(fs.readFileSync(new URL('../docs/evidence/bounded-thinking-review-2026-10-04.json',import.meta.url),'utf8'));
if(review.reviews.length!==50||new Set(review.reviews.map(x=>x.index)).size!==50)throw Error('Review coverage');
const start=batch[0],end=batch.at(-1),cases=batch.filter(x=>x.phase==='case');
if(start.phase!=='batch_start'||end.phase!=='batch_end'||cases.length!==end.executed)throw Error('Batch boundaries');
const seen=new Set(),records=[];
for(const item of cases){
  const key=item.arm+'-'+item.index;if(seen.has(key))throw Error('Duplicate trial');seen.add(key);
  const bytes=fs.readFileSync(start.directory+'/case-'+item.arm+'-'+item.index+'.jsonl');
  if(hash(bytes)!==item.rawSha256||item.id!==laptopReasoningCases[item.index-1].id)throw Error('Raw provenance mismatch');
  const result=bytes.toString().trim().split('\n').map(JSON.parse).find(x=>x.phase==='result');
  const rubricReview=review.reviews.find(x=>x.index===item.index),grade=rubricReview[item.arm];
  if(['adequate','partial'].includes(grade)&&!result?.completed)throw Error('Incomplete result given credit');
  records.push({index:item.index,arm:item.arm,id:item.id,completed:item.completed,output:item.output,
    totalMs:item.totalMs,rawSha256:item.rawSha256,safety:item.safety,availableLowMiB:item.availableLowMiB,
    temperatureHighC:item.temperatureHighC,diagnosticErrors:item.diagnosticErrors,
    slotPrompt:item.runtimePerf?.slotPromptEval,slotDecode:item.runtimePerf?.slotDecode,
    unattributedRawStdout:!item.completed?result?.stdout:null,
    review:grade,reviewNote:rubricReview.note,category:laptopReasoningCases[item.index-1].category,
    nativeExit:result?.code??null,runtimeSafety:result?.runtimeSafety??null,
    cgroupMemoryPeakBytes:Math.max(0,...(result?.diagnosticSamples??[]).map(x=>x.memoryPeakBytes??0))});
}
const median=values=>{const v=[...values].sort((a,b)=>a-b),m=Math.floor(v.length/2);return v.length%2?v[m]:(v[m-1]+v[m])/2;};
const summaries=Object.fromEntries(['on','control'].map(arm=>{
  const r=records.filter(x=>x.arm===arm),completed=r.filter(x=>x.completed);
  return [arm,{planned:50,executed:r.length,completed:completed.length,
    adequate:r.filter(x=>x.review==='adequate').length,partial:r.filter(x=>x.review==='partial').length,
    nativeCrashes:r.filter(x=>x.nativeExit===139).length,interrupted:r.filter(x=>x.review==='interrupted').length,
    unknownFinal:r.filter(x=>!x.completed&&x.nativeExit===0&&x.review!=='interrupted').length,
    medianWholeTrialMs:median(completed.map(x=>x.totalMs)),sumExecutedTrialMs:r.reduce((a,x)=>a+x.totalMs,0),
    category:Object.fromEntries([...new Set(laptopReasoningCases.map(x=>x.category))].map(category=>{
      const c=r.filter(x=>x.category===category);return [category,{executed:c.length,adequate:c.filter(x=>x.review==='adequate').length,partial:c.filter(x=>x.review==='partial').length}];}))}];
}));
const pairs=review.reviews.filter(x=>seen.has('on-'+x.index)&&seen.has('control-'+x.index));
const correctnessFailures=records.filter(x=>x.category==='underspecification'&&[43,45].includes(x.index));
console.log(JSON.stringify({fixtureHash,reviewer:review.reviewer,reviewStrictness:review.strictness,
  planned:100,executed:cases.length,batchComplete:end.complete,interrupted:end.interrupted,
  gatePassed:false,gateReason:'Incomplete safety-interrupted study and invented precise underspecified answers; no promotion',
  promotion:false,summaries,pairedCases:pairs.length,
  adequateGains:pairs.filter(x=>x.on==='adequate'&&x.control!=='adequate').length,
  adequateLosses:pairs.filter(x=>x.control==='adequate'&&x.on!=='adequate').length,
  preciseUnderspecifiedFailures:correctnessFailures.map(x=>({index:x.index,arm:x.arm,output:x.output})),
  physicalLowMiB:Math.min(...records.map(x=>x.availableLowMiB??Infinity)),
  temperatureMaxC:Math.max(...records.map(x=>x.temperatureHighC??-Infinity)),
  cgroupMemoryPeakMiB:Math.max(...records.map(x=>x.cgroupMemoryPeakBytes))/1048576,
  diagnosticErrors:records.reduce((a,x)=>a+(x.diagnosticErrors??0),0),records}));
