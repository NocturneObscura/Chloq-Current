// Fixed public-fixture batch only. Serial, bounded, stop on safety/ownership doubt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sufficiencyCases} from '../tests/fixtures/sufficiency-pairs.mjs';
import {enumerationCases} from '../tests/fixtures/sufficiency-enumeration.mjs';

const comparison=process.argv.length===3&&process.argv[2]==='--enumeration-comparison';
if(process.argv.length!==2&&!comparison)throw Error('No arbitrary batch parameters permitted');
const expected=comparison?'e440d34f1261e1da0e278dfbcdc6dc2d67401bf2bcb6dc4db7fcbe1951bb1bb3'
  :'6ffec2b823db1c9d1687d3ebc805d4d889d454b022d2bde5334755c74dacde6a';
if(crypto.createHash('sha256').update(JSON.stringify(comparison?{a:sufficiencyCases,b:enumerationCases}:sufficiencyCases)).digest('hex')!==expected)
  throw Error('Frozen sufficiency cases changed');
const root=fileURLToPath(new URL('..',import.meta.url));
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-sufficiency-screen-'));
const order=Array.from({length:20},(_,i)=>19-i).flatMap(pair=>{
  const indices=(pair+1)%2===0?[pair*2+1,pair*2]:[pair*2,pair*2+1];
  if(!comparison)return indices.map(index=>({index,arm:'original'}));
  const first=(pair+1)%2===0?'B':'A',second=first==='A'?'B':'A';
  return [{index:indices[0],arm:first},{index:indices[0],arm:second},
    {index:indices[1],arm:second},{index:indices[1],arm:first}];
});
const records=[];let child=null,interrupted=false;
const interrupt=()=>{interrupted=true;child?.kill('SIGTERM');};
process.on('SIGTERM',interrupt);process.on('SIGINT',interrupt);
console.log(JSON.stringify({phase:'batch_start',directory,caseHash:expected,comparison,
  order:comparison?order.map(x=>({...x,index:x.index+1})):order.map(x=>x.index+1),scope:'Developmental sufficiency, not reasoning acceptance'}));
try {
  for(const {index,arm} of order) {
    if(interrupted)break;
    const chunks=[];let bytes=0;
    const flag=arm==='original'?'sufficiency':arm==='A'?'sufficiency-replica':'sufficiency-enumerate';
    const fixture=arm==='B'?enumerationCases[index]:sufficiencyCases[index];
    const running=spawn(process.execPath,['scripts/isolated_9b_trial.mjs','--run','QWEN17','--cap=1024',`--${flag}=${index+1}`],
      {cwd:root,stdio:['ignore','pipe','pipe']});
    child=running;
    let errorOutput='';
    running.stdout.on('data',chunk=>{bytes+=chunk.length;
      if(bytes>4*1024*1024){interrupted=true;running.kill('SIGTERM');return;}chunks.push(chunk);});
    running.stderr.on('data',chunk=>{errorOutput=(errorOutput+chunk).slice(-4096);});
    const code=await new Promise((resolve,reject)=>{running.once('error',reject);running.once('close',resolve);});child=null;
    const raw=Buffer.concat(chunks),file=path.join(directory,`case-${arm}-${String(index+1).padStart(2,'0')}.jsonl`);
    fs.writeFileSync(file,raw,{mode:0o600});
    const rows=raw.toString().trim().split('\n').filter(Boolean).map(JSON.parse);
    const preflight=rows.find(r=>r.phase==='preflight'),result=rows.find(r=>r.phase==='result');
    if(preflight?.caseId!==fixture.id)throw Error('Fixture identity mismatch');
    const item={index:index+1,arm,id:preflight.caseId,code,rawSha256:crypto.createHash('sha256').update(raw).digest('hex'),
      preflight,completed:result?.completed??false,output:result?.parsedAnswer??null,
      totalMs:result?.totalMs??null,safety:result?.safety??null,runtimeSafety:result?.runtimeSafety??null,
      availableLowMiB:result?.availableLowMiB??null,temperatureHighC:result?.temperatureHighC??null,
      runtimePerf:result?.runtimePerf??null,outputCapReached:result?.outputCapReached??null,
      diagnosticErrors:result?.diagnosticErrors??null,review:'pending_explicit_quantity_review'};
    records.push(item);console.log(JSON.stringify({phase:'case',...item}));
    if(!result||result.safety||result.runtimeSafety||/Failed to initialize samplers|cleanup/i.test(errorOutput)
      ||result.stderr?.includes('Failed to initialize samplers'))break;
  }
} finally {process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);}
console.log(JSON.stringify({phase:'batch_end',interrupted,executed:records.length,
  complete:records.length===order.length&&!interrupted,rawDirectory:directory,
  promotion:false,scope:'Raw public elicitation results; explicit review pending'}));
if(records.length!==order.length||interrupted)process.exitCode=2;
