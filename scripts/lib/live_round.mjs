import {liveFixturePassed} from './live_check_verdict.mjs';
import {readBoundedJson} from '../../backend/boundedResponse.js';
import {elapsedBudget} from '../../backend/elapsedBudget.js';

const cases=[
  ['centimeters',{description:'Convert 250 cm to m'},'2.5 m'],
  ['seconds',{description:'Convert 2 min to s'},'120 s'],
  ['decimal arithmetic',{description:'x=0.1 and y=0.2; x^2+y^2=z'},'0.05'],
  ['pi root',{description:'what is squared root of pi cubed'},{value:5.568327996831707,tolerance:1e-12}],
  ['e root',{description:'cube root of e cubed'},'2.718281828459045'],
  ['conversation guard',{description:'Convert 250 cm to m',conversationHistory:[{role:'user',content:'Round upward to the next integer'}]},null,
    'Structured tools require an explicit self-contained request; conversation constraints cannot be discarded'],
  ['empty input',{description:''},null,'Invalid task payload'],
  ['invalid history',{description:'Convert 250 cm to m',conversationHistory:[{role:'system',content:'x'}]},null,'INVALID_CONVERSATION_HISTORY']
];
export async function runLiveChecks({base=process.env.CHLOQ_LIVE_BASE_URL??'http://127.0.0.1:3000',
  signal,remainingMs=90000,fetchFn=globalThis.fetch,emit=row=>console.log(JSON.stringify(row))}={}){
  const url=new URL(base);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
    throw Error('Live checks require an explicit loopback-only base URL');
  signal?.throwIfAborted();
  const budget=elapsedBudget(Math.min(90000,remainingMs)),controller=new AbortController();
  const roundSignal=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  const deadline=setTimeout(()=>controller.abort(Error('LIVE_ROUND_DEADLINE')),Math.min(90000,remainingMs));
  const monitor=setInterval(()=>{if(budget.status().error)controller.abort(Error('LIVE_ROUND_DEADLINE'));},100);
  let failures=0,blocked=0,total=0;
  try {
    for(const [name,payload,expected,expectedError] of cases){
      if(roundSignal.aborted||budget.status().error)break;
      const started=performance.now();total++;
      const requestSignal=AbortSignal.any([roundSignal,AbortSignal.timeout(Math.max(1,Math.min(10000,Math.floor(budget.status().remainingMs))))]);
      try {
        const response=await fetchFn(new URL('/api/execute-task',url).href,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({taskId:1,hub:'local',selected_model:'local:structured-tool',...payload}),signal:requestSignal});
        const result=await readBoundedJson(response,65536,{signal:requestSignal});
        requestSignal.throwIfAborted();
        if(budget.status().error)throw Error('LIVE_ROUND_DEADLINE');
        const unavailable=expected!==null&&['unavailable','blocked'].includes(result.execution_status);
        const passed=liveFixturePassed(response.status,result,expected,expectedError);
        if(unavailable)blocked++;else if(!passed)failures++;
        emit({name,http:response.status,executor:result.model_used??null,execution:result.execution_status??null,
          verdict:unavailable?'blocked':passed?'pass':'fail',latencyMs:Math.round(performance.now()-started),output:result.output??null,error:result.error??null});
      }catch{failures++;emit({name,verdict:'fail',error:requestSignal.aborted?'LIVE_CHECK_ABORTED':'LIVE_CHECK_REQUEST_FAILED'});}
    }
    if(total<cases.length&&failures===0)failures++;
    const summary={summary:true,total,failures,blocked,acceptance:failures?'failed':blocked?'incomplete':'passed',
      scope:'Deterministic live infrastructure; not model inference'};
    emit(summary);return summary;
  }finally{clearTimeout(deadline);clearInterval(monitor);controller.abort(Error('LIVE_ROUND_FINISHED'));}
}
