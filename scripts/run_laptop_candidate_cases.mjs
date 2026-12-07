import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {laptopReasoningCases} from '../tests/fixtures/laptop-reasoning-cases.mjs';

// Exploratory public-only candidate suite,not production or frozen acceptance.
// One child at a time. Child independently enforces admission/isolation/thermal
// and whole-request deadline. No arbitrary input,path,model,credentials or cloud.
const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--run'||!/^--from=(?:[1-9]|[1-4][0-9]|50)$/.test(args[1]))
  throw Error('Use --run --from=1..50 for repository public cases only');
const from=Number(args[1].slice(7));
const trial=fileURLToPath(new URL('./isolated_9b_trial.mjs',import.meta.url));
let active=null,interrupted=false;
const interrupt=()=>{interrupted=true;active?.kill('SIGTERM');};
process.on('SIGTERM',interrupt);process.on('SIGINT',interrupt);
let executed=0,incomplete=0,blocked=0;
try{
  for(let index=from;index<=laptopReasoningCases.length&&!interrupted;index++){
    const records=[];let pending='',outputBytes=0,protocolError=null;
    active=spawn(process.execPath,[trial,'--run','QWEN17','--cap=1024',`--case=${index}`],
      {stdio:['ignore','pipe','pipe']});
    active.stdout.on('data',chunk=>{
      outputBytes+=chunk.length;
      if(outputBytes>2*1024*1024){protocolError='bounded public trial output exceeded';active.kill('SIGTERM');return;}
      pending+=chunk.toString();
      let end;
      while((end=pending.indexOf('\n'))!==-1){
        const line=pending.slice(0,end);pending=pending.slice(end+1);
        if(!line.trim())continue;
        try{records.push(JSON.parse(line));}catch{protocolError='invalid trial protocol';active.kill('SIGTERM');}
      }
    });
    active.stderr.on('data',chunk=>{outputBytes+=chunk.length;if(outputBytes>2*1024*1024){protocolError='bounded trial error output exceeded';active.kill('SIGTERM');}});
    const code=await new Promise((resolve,reject)=>{active.once('exit',resolve);active.once('error',reject);});
    active=null;
    const preflight=records.find(r=>r.phase==='preflight');
    const result=records.find(r=>r.phase==='result');
    const preparationBlock=records.find(r=>r.phase==='blocked');
    if(preparationBlock){blocked++;console.log(JSON.stringify({phase:'blocked',index,preflight,preparationBlock}));break;}
    if(preflight?.admitted===false){blocked++;console.log(JSON.stringify({phase:'blocked',index,preflight}));break;}
    if(protocolError||!result){console.log(JSON.stringify({phase:'failed',index,code,error:protocolError??'trial result unavailable'}));process.exitCode=1;break;}
    executed++;if(!result.completed)incomplete++;
    console.log(JSON.stringify({phase:'case',index,caseId:result.caseId,executor:'isolated:Qwen3-1.7B-Q4_K_M',
      prompt:result.publicPrompt,rubric:result.rubric,output:result.parsedAnswer,completed:result.completed,
      outputCapReached:result.outputCapReached,verification:'unverified_requires_rubric_review',
      code:result.code,safety:result.safety,latencyMs:result.totalMs,runtimeMs:result.elapsedMs,
      runtimePerf:result.runtimePerf,availableLowMiB:result.availableLowMiB,temperatureHighC:result.temperatureHighC,
      lastDiagnostics:result.diagnosticSamples.at(-1)??null,preflight}));
    if(result.safety){process.exitCode=1;break;}
  }
  console.log(JSON.stringify({phase:'summary',from,executed,incomplete,blocked,interrupted,
    correctness:'Not graded by runner; requires full rubric review',acceptance:'incomplete_exploratory'}));
  if(interrupted)process.exitCode=130;
  else if(blocked&&!process.exitCode)process.exitCode=2;
}finally{
  process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);
}
