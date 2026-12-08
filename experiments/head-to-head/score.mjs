import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

export const arms=Object.freeze(['chloq','hermes','direct']);
const states=new Set(['completed','failed','timeout','unsupported','not_run']);
const serial=v=>typeof v==='string'&&v.length>0&&v.length<=180;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const bad=what=>{throw Error('Invalid benchmark receipt: '+what);};
const quantile=(a,q)=>a.length?[...a].sort((x,y)=>x-y)[Math.ceil(a.length*q)-1]:null;

export function score(corpus,receipt){
  if(!Array.isArray(corpus)||corpus.length!==12||new Set(corpus.map(c=>c.id)).size!==12)bad('corpus');
  const m=receipt?.match;
  if(receipt?.version!==1||!m||!serial(m.host)||![m.modelSha,m.runtimeSha,m.settingsSha].every(sha)
    ||!Number.isSafeInteger(m.context)||m.context<1||!Number.isSafeInteger(m.repetition)||m.repetition<1
    ||m.phase!=='cold'||m.tools!=='none')bad('matched cold trial metadata');
  if(!Array.isArray(receipt.runs)||receipt.runs.length!==arms.length||new Set(receipt.runs.map(r=>r.arm)).size!==arms.length)
    bad('arm coverage');
  const evidenceRefs=new Set();
  return {repetition:m.repetition,deadlineMs:45000,arms:arms.map(arm=>{
    const run=receipt.runs.find(r=>r.arm===arm);
    if(!run||!serial(run.version)||!Array.isArray(run.records)||run.records.length!==corpus.length
      ||new Set(run.records.map(r=>r.id)).size!==corpus.length)bad(arm+' case coverage');
    if(run.records.some(r=>!['unsupported','not_run'].includes(r.status))
      &&!['host','modelSha','runtimeSha','settingsSha','context'].every(k=>run.observed?.[k]===m[k]))
      bad(arm+' observed configuration does not match');
    const supported=[],within=[];
    const byLane={};
    const out={arm,total:corpus.length,comparable:0,unsupported:0,notRun:0,unverified:0,observedEgress:0,
      correctWithin45s:0,byLane};
    for(const c of corpus){
      const r=run.records.find(r=>r.id===c.id),e=r?.evidence;
      if(!r||!states.has(r.status))bad(arm+' case '+c.id);
      const lane=byLane[c.lane]??={total:0,within45s:0};lane.total++;
      if(e!==undefined){
        if(!serial(e?.ref)||evidenceRefs.has(e.ref))bad('missing or reused evidence reference');
        evidenceRefs.add(e.ref);
        if(Number.isSafeInteger(e.outsideConnections)&&e.outsideConnections>0)out.observedEgress++;
      }
      if(r.status==='unsupported'){out.unsupported++;continue;}
      if(r.status==='not_run'){out.notRun++;continue;}
      if(!e||e.rawInference!==true||e.cold!==true||e.outsideConnections!==0||e.cleanup!==true
         ||typeof r.elapsedMs!=='number'||!Number.isFinite(r.elapsedMs)||r.elapsedMs<0){
        out.unverified++;continue;
      }
      out.comparable++;
      let correct=false;
      if(r.status==='completed'&&typeof r.output==='string'&&r.output.length<=16384){
        try{correct=isDeepStrictEqual(JSON.parse(r.output),c.expected);}catch{}
      }
      supported.push(correct);
      if(correct&&r.elapsedMs<=45000){within.push(r.elapsedMs);out.correctWithin45s++;lane.within45s++;}
    }
    return {...out,answerAccuracy:supported.length?supported.filter(Boolean).length/supported.length:null,
      medianMsCorrectWithinDeadline:quantile(within,.5),p95MsCorrectWithinDeadline:quantile(within,.95)};
  })};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv.length!==3)throw Error('Usage: node score.mjs receipt.json');
  const corpusBytes=readFileSync(new URL('./cases.json',import.meta.url));
  const expectedSha=readFileSync(new URL('./cases.sha256',import.meta.url),'utf8').trim();
  if(createHash('sha256').update(corpusBytes).digest('hex')!==expectedSha)bad('changed frozen corpus');
  console.log(JSON.stringify(score(JSON.parse(corpusBytes),JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));
}
