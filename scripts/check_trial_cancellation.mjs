import fs from 'node:fs';
import os from 'node:os';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Real cancellation of one closed public fixture only. Not an app/API benchmark.
if(process.argv.slice(2).join(' ')!=='--run')throw Error('Use --run for fixed public cancellation check');
const trial=fileURLToPath(new URL('./isolated_9b_trial.mjs',import.meta.url));
const before=new Set(fs.readdirSync(os.tmpdir()).filter(x=>x.startsWith('chloq-public-fixture-')));
const started=performance.now();
const child=spawn(process.execPath,[trial,'--run','QWEN17','--cap=1024','--case=2','--thinking=on'],
  {stdio:['ignore','pipe','pipe']});
const unit=`chloq-rd9b-${child.pid}.service`;
let pending='',records=[],bytes=0,cancelAt=null,protocolError=null;
const cancel=()=>{if(cancelAt===null){cancelAt=performance.now();child.kill('SIGTERM');}};
const watchdog=setTimeout(cancel,180000);
const interrupt=()=>cancel();
process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
child.stdout.on('data',chunk=>{
  bytes+=chunk.length;
  if(bytes>2*1024*1024){protocolError='bounded public output exceeded';cancel();return;}
  pending+=chunk.toString();
  let end;
  while((end=pending.indexOf('\n'))!==-1){
    const line=pending.slice(0,end);pending=pending.slice(end+1);
    if(!line.trim())continue;
    try{records.push(JSON.parse(line));}catch{protocolError='invalid public trial protocol';cancel();}
  }
});
child.stderr.on('data',chunk=>{bytes+=chunk.length;if(bytes>2*1024*1024){protocolError='bounded public error output exceeded';cancel();}});
// Child buffers its CLI output,so detect actual runtime scope state independently.
// A populated cgroup with CPU use establishes runtime activity (possibly load),
// not necessarily decoding, first generated token or a completed model answer.
let observedActive=false;
const probe=setInterval(()=>{
  if(cancelAt!==null)return;
  const result=spawnSync('systemctl',['--user','show',unit,'--property=ControlGroup','--value'],
    {encoding:'utf8',timeout:500,maxBuffer:4096});
  const group=result.stdout?.trim();
  if(!group||!group.startsWith('/'))return;
  try{
    const root='/sys/fs/cgroup'+group;
    const cpu=Number(fs.readFileSync(root+'/cpu.stat','utf8').match(/^usage_usec (\d+)$/m)?.[1]);
    const procs=fs.readFileSync(root+'/cgroup.procs','utf8').trim();
    if(cpu>=5000000&&procs){observedActive=true;cancel();}
  }catch{/* scope not initialized or already gone */}
},250);
try{
  const code=await new Promise((resolve,reject)=>{child.once('exit',resolve);child.once('error',reject);});
  const state=spawnSync('systemctl',['--user','show',unit,'--property=ActiveState','--value'],
    {encoding:'utf8',timeout:2000,maxBuffer:4096});
  const remaining=fs.readdirSync(os.tmpdir()).filter(x=>x.startsWith('chloq-public-fixture-')&&!before.has(x));
  const result=records.find(x=>x.phase==='result');
  const activeState=state.stdout?.trim()??'';
  const blocked=records.find(x=>x.phase==='preflight')?.admitted===false;
  const scopeInactive=state.status===0&&['inactive','failed'].includes(activeState);
  const scopeAbsent=state.status!==0&&/could not be found|not found/i.test(state.stderr??'');
  const passed=!blocked&&!protocolError&&observedActive&&cancelAt!==null
    &&result?.safety==='interrupted'&&result.completed===false
    &&(scopeInactive||scopeAbsent)&&remaining.length===0;
  console.log(JSON.stringify({phase:'cancellation_check',passed,blocked,code,observedActive,
    latencyMs:Math.round(performance.now()-started),
    cancellationMs:cancelAt===null?null:Math.round(performance.now()-cancelAt),
    activeState,temporaryFixtureCount:remaining.length,protocolError,
    result:result?{safety:result.safety,completed:result.completed,availableLowMiB:result.availableLowMiB,
      temperatureHighC:result.temperatureHighC}:null,
    scope:'Public isolated CLI lifecycle only;not HTTP cancellation or reasoning acceptance'}));
  process.exitCode=passed?0:blocked?2:1;
}finally{
  clearTimeout(watchdog);clearInterval(probe);
  process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);
}
