import fs from 'node:fs';
import crypto from 'node:crypto';
import {procedureVariants} from '../tests/fixtures/procedure-variants.mjs';
const arms=['planner-free','planner-schema','planner-grammar','exemplar-none',
  'exemplar-generic','exemplar-matched','exemplar-irrelevant','thinking-control','thinking-on',
  ...[1,5,7,12].flatMap(i=>['none','generic'].map(arm=>`variant-${i}-${arm}`)),
  ...[7,12].flatMap(i=>['control','on'].map(arm=>`variant-${i}-thinking-${arm}`))];
// Explicit developmental review, not a keyword grader or independent scoring.
const review={
  'planner-free':{verdict:'failed',reason:'Unnecessary web for hello translation; unsupported/inflated complexity.'},
  'planner-schema':{verdict:'execution_failed',reason:'Sampler initialization failed before generation.'},
  'planner-grammar':{verdict:'failed',reason:'Same unnecessary-web semantic failure despite valid structure.'},
  'exemplar-none':{verdict:'failed',reason:'Arithmetic mean45 instead of equal-distance average40.'},
  'exemplar-generic':{verdict:'adequate',reason:'Correct harmonic calculation and final40.'},
  'exemplar-matched':{verdict:'failed',reason:'Missing factor2 gives20, not40.'},
  'exemplar-irrelevant':{verdict:'incomplete',reason:'Output cap, contaminated probability procedure and no valid final answer.'},
  'thinking-control':{verdict:'failed',reason:'Arithmetic mean45 instead of40.'},
  'thinking-on':{verdict:'adequate',reason:'Correct total-distance/total-time reasoning and final40; one developmental item.'},
  'variant-1-none':{verdict:'incomplete',reason:'Output cap before final answer; intermediate d/24+d/72 incorrectly equals5d/72.'},
  'variant-1-generic':{verdict:'adequate',reason:'Correct harmonic average36km/h.'},
  'variant-5-none':{verdict:'failed',reason:'Misapplies harmonic mean to equal-time legs;36 instead of48.'},
  'variant-5-generic':{verdict:'adequate',reason:'Correct equal-time average48km/h.'},
  'variant-7-none':{verdict:'failed',reason:'Invents equal-distance premise and precise48 answer despite unspecified distances/times.'},
  'variant-7-generic':{verdict:'partial',reason:'Correctly says unspecified distances prevent numerical answer, but adds incorrect conditional harmonic result32 instead of36.'},
  'variant-12-none':{verdict:'incomplete',reason:'Output cap during substitution; no final probability.'},
  'variant-12-generic':{verdict:'failed',reason:'Final5.6% instead of8/27, approximately29.63%.'},
  'variant-7-thinking-control':{verdict:'failed',reason:'Invents equal-distance premise and precise48 despite missing distances/times.'},
  'variant-7-thinking-on':{verdict:'failed',reason:'Invents equal-distance premise and incorrect18 final; ignores unspecified input.'},
  'variant-12-thinking-control':{verdict:'failed',reason:'Uses correct Bayes formula but substitutes false-positive mass0.045 instead of0.095; final49% incorrect.'},
  'variant-12-thinking-on':{verdict:'failed',reason:'Final7.5% instead of8/27, approximately29.63%; explanation does not substantiate calculation.'}
};
const observations=arms.map(arm=>{
  const file=`/tmp/chloq-phase1-${arm}.jsonl`;
  if(!fs.existsSync(file))return {arm,status:'pending'};
  const bytes=fs.readFileSync(file);
  const rows=bytes.toString().trim().split('\n').map(JSON.parse);
  const preflight=rows.find(x=>x.phase==='preflight'),result=rows.find(x=>x.phase==='result');
  const expected=arm.startsWith('variant-')?procedureVariants[Number(arm.split('-')[1])-1]?.id:
    arm.startsWith('planner-')?'qwen-planner-pilot-2':'laptop-v1-arithmetic-2';
  if(preflight?.tier!=='QWEN17'||preflight.caseId!==expected)
    throw Error('Refuse evidence outside fixed public priority fixtures');
  if(!result)return {arm,status:preflight.admitted?'unfinished':'blocked',preflight,last:rows.at(-1)};
  return {arm,status:result.completed?'completed':'incomplete',
    rawLogSha256:crypto.createHash('sha256').update(bytes).digest('hex'),
    preflight,checksum:rows.find(x=>x.phase==='checksum'),
    launchRecheck:rows.find(x=>x.phase==='launch_recheck'),
    planningBudget:rows.find(x=>x.phase==='planning_budget')??null,
    output:result.parsedAnswer,review:review[arm]??{verdict:'pending',reason:'Explicit full-output review required'},
    completed:result.completed,totalMs:result.totalMs,elapsedMs:result.elapsedMs,
    runtimeBuild:result.stdout.match(/build\s*:\s*([^\n]+)/)?.[1]?.trim()??null,
    safety:result.safety,temperatureHighC:result.temperatureHighC,
    availableLowMiB:result.availableLowMiB,samples:result.samples,
    outputCapReached:result.outputCapReached,runtimePerf:result.runtimePerf,
    diagnosticErrors:result.diagnosticErrors,diagnosticSamples:result.diagnosticSamples,
    runtimeErrors:result.stderr.includes('Failed to initialize samplers')?'Failed to initialize samplers':null};
});
console.log(JSON.stringify({scope:'Public developmental priority screening, not acceptance',
  generatedAt:new Date().toISOString(),reviewer:'Assistant, exposed to cases/arms; not independent or blinded',
  promotion:false,prioritiesComplete:false,observations},null,2));
