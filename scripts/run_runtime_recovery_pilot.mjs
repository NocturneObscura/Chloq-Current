import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const cases=[2,7,15,16,24,28,35,39,42,48];
export function runPilot({spawn=spawnSync,emit=row=>console.log(JSON.stringify(row))}={}){
let executed=0,halted=false;
for(const index of cases){
  const child=spawn(process.execPath,['scripts/isolated_9b_trial.mjs','--run','QWEN17','--cap=1024',
    `--case=${index}`,'--runtime=official-b11200-pilot'],{encoding:'utf8',timeout:190000,maxBuffer:1024*1024});
  const records=(child.stdout??'').trim().split('\n').map(line=>{try{return JSON.parse(line);}catch{return null;}});
  const preflight=records.find(row=>row?.phase==='preflight'),result=records.find(row=>row?.phase==='result');
  emit({index,preflight,result,childStatus:child.status,
    verification:'unverified_requires_rubric_review',scope:'Seen developmental fixtures; not a fresh holdout'});
  if(result)executed++;
  if(child.error||!preflight?.admitted||!result||result.safety||result.code!==0){halted=true;break;}
}
const summary={summary:true,executed,planned:cases.length,halted,
  acceptance:'not_established_requires_rubric_review'};
emit(summary);return summary;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.slice(2).join(' ')!=='--run')throw Error('Use --run for the frozen ten-case public pilot');
  process.exitCode=runPilot().halted?1:0;
}
