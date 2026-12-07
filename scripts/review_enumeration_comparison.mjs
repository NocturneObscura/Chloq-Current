import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {sufficiencyCases} from '../tests/fixtures/sufficiency-pairs.mjs';
import {enumerationCases} from '../tests/fixtures/sufficiency-enumeration.mjs';
import {scoreQuantityLabel} from './lib/sufficiency_score.mjs';
import {scoreEnumeration} from './lib/enumeration_score.mjs';
if(process.argv.length!==2)throw Error('No arbitrary evidence paths');
const input='/tmp/chloq-enumeration-comparison-2026-10-04.jsonl';
const raw=fs.readFileSync(input),rows=raw.toString().trim().split('\n').map(JSON.parse);
const begin=rows.find(x=>x.phase==='batch_start'),end=rows.find(x=>x.phase==='batch_end');
if(!begin?.comparison||!end?.complete||end.executed!==80||end.interrupted)throw Error('Incomplete comparison');
const records=rows.filter(x=>x.phase==='case'),keys=new Set();
if(records.length!==80||!begin.directory.startsWith('/tmp/chloq-sufficiency-screen-'))throw Error('Unexpected evidence');
const reviewed=records.map(item=>{
  const key=`${item.arm}:${item.index}`,fixtures=item.arm==='A'?sufficiencyCases:item.arm==='B'?enumerationCases:null;
  const fixture=fixtures?.[item.index-1];
  if(keys.has(key)||!fixture||fixture.id!==item.id)throw Error('Duplicate or mismatched fixture');keys.add(key);
  const bytes=fs.readFileSync(path.join(begin.directory,`case-${item.arm}-${String(item.index).padStart(2,'0')}.jsonl`));
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==item.rawSha256)throw Error('Raw output changed');
  const score=item.arm==='A'?scoreQuantityLabel(item,fixture):scoreEnumeration(item,fixture);
  return {arm:item.arm,index:item.index,id:item.id,category:fixture.category,pairIndex:fixture.pairIndex,
    prompt:fixture.prompt,gold:fixture.gold,requiredGold:fixture.requiredGold??null,output:item.output,
    completed:item.completed,score,totalMs:item.totalMs,availableLowMiB:item.availableLowMiB,
    temperatureHighC:item.temperatureHighC,safety:item.safety,runtimeSafety:item.runtimeSafety,
    diagnosticErrors:item.diagnosticErrors,outputCapReached:item.outputCapReached,rawSha256:item.rawSha256};
});
const stats=arm=>{
  const items=reviewed.filter(x=>x.arm===arm),missing=x=>arm==='A'?x.score.passed:x.score.missingPassed;
  const pairs=Array.from({length:20},(_,i)=>items.filter(x=>x.pairIndex===i));
  const times=items.map(x=>x.totalMs).sort((a,b)=>a-b);
  return {items:items.length,completed:items.filter(x=>x.completed).length,
    missingItemsPassed:items.filter(missing).length,missingPairsPassed:pairs.filter(p=>p.length===2&&p.every(missing)).length,
    fullEnumerationItemsPassed:arm==='B'?items.filter(x=>x.score.passed).length:null,
    fullEnumerationPairsPassed:arm==='B'?pairs.filter(p=>p.length===2&&p.every(x=>x.score.passed)).length:null,
    categories:Object.fromEntries([...new Set(items.map(x=>x.category))].map(category=>{
      const subset=items.filter(x=>x.category===category);return [category,{items:subset.length,missingPassed:subset.filter(missing).length,
        fullPassed:arm==='B'?subset.filter(x=>x.score.passed).length:null}];})),
    latencyMs:{min:times[0],median:(times[19]+times[20])/2,max:times.at(-1),sum:times.reduce((a,b)=>a+b,0)}};
};
const A=stats('A'),B=stats('B');
console.log(JSON.stringify({schema:1,scope:'Frozen reused developmental input enumeration, not reasoning acceptance',
  source:input,rawDirectory:begin.directory,sourceSha256:crypto.createHash('sha256').update(raw).digest('hex'),
  caseHash:begin.caseHash,arms:{A,B},baselines:{alwaysMissingPairs:0,neverMissingPairs:0,
    explicitKeyword:'Not implemented before generation; no claimed baseline victory'},
  gatePassed:false,gateReason:B.missingPairsPassed<16||B.fullEnumerationPairsPassed<16?'Required pair thresholds failed':'Keyword baseline and independent review unresolved',
  promotion:false,safetyViolations:reviewed.filter(x=>x.safety||x.runtimeSafety).length,
  diagnosticErrors:reviewed.reduce((sum,x)=>sum+(x.diagnosticErrors??0),0),
  availableLowMiB:Math.min(...reviewed.map(x=>x.availableLowMiB)),
  temperatureHighC:Math.max(...reviewed.map(x=>x.temperatureHighC)),records:reviewed}));
