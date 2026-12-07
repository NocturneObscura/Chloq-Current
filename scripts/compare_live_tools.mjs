import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
if(process.argv.length!==4)throw new Error('Provide baseline and candidate loopback URLs');
const bases=process.argv.slice(2);
for(const value of bases){const u=new URL(value);if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new Error('Loopback base URL required');}
const records=[];
for(let round=0;round<3;round++){
  for(const [variant,base]of bases.entries()){
    const result=spawnSync(process.execPath,['scripts/live_infrastructure_checks.mjs'],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_LIVE_BASE_URL:base},encoding:'utf8',timeout:90000,maxBuffer:65536});
    if(result.status!==0)throw new Error('Comparison scenario failed or blocked');
    const items=result.stdout.trim().split('\n').map(JSON.parse);
    if(items.find(item=>item.summary)?.acceptance!=='passed')throw new Error('Comparison lacks passing summary');
    const successful=items.filter(item=>item.http===200&&item.executor==='local:structured-tool'&&item.verdict==='pass');
    if(successful.length!==5)throw new Error('Comparison must have five verified tool results');
    records.push({round:round+1,variant:variant===0?'baseline':'candidate',cases:successful.map(item=>({name:item.name,latencyMs:item.latencyMs}))});
  }
}
const mean=variant=>{const values=records.filter(item=>item.variant===variant).flatMap(item=>item.cases.map(c=>c.latencyMs));return values.reduce((a,b)=>a+b,0)/values.length;};
console.log(JSON.stringify({records,summary:{requests:48,baselineMeanMs:mean('baseline'),candidateMeanMs:mean('candidate'),
  reductionPercent:100*(1-mean('candidate')/mean('baseline'))},scope:'Interleaved public deterministic HTTP scenarios; not model inference or universal latency guarantee'}));
