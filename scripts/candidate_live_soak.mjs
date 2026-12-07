import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
import {processIdentity,sameProcess} from '../backend/processIdentity.js';
import {runLiveSoak,soakWindow} from './lib/live_soak.mjs';
import {stopOwnedChild} from './lib/soak_owner.mjs';

const minutes=Number(process.argv[2]??30);
if(!Number.isInteger(minutes)||minutes<1||minutes>50)throw Error('Duration must be1..50 minutes');
if(process.platform!=='linux')throw Error('Owned live candidate requires Linux');
const root=fileURLToPath(new URL('..',import.meta.url));
const controller=new AbortController(),window=soakWindow(minutes*60000);
let directory,server,identity,monitor,safety=null,peakRss=0,availableLow=Infinity,temperatureHigh=-Infinity,samples=0,interrupted=false;
const abort=reason=>controller.abort(Error(reason));
const interrupt=()=>{interrupted=true;abort('CANDIDATE_INTERRUPTED');};
process.on('SIGTERM',interrupt);process.on('SIGINT',interrupt);
const observe=()=>{
  const available=Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m)?.[1])/1024;
  const temperature=linuxCpuTemperature()?.value;
  if(!Number.isFinite(available)||available<900||!Number.isFinite(temperature)||temperature>=85)throw Error('CANDIDATE_HOST_SAFETY');
  let rss=null;
  if(server){
    if(!sameProcess(identity,processIdentity(server.pid)))throw Error('CANDIDATE_IDENTITY_LOST');
    rss=Number(fs.readFileSync(`/proc/${server.pid}/status`,'utf8').match(/^VmRSS:\s+(\d+) kB$/m)?.[1])/1024;
    if(!Number.isFinite(rss))throw Error('CANDIDATE_OBSERVATION_UNAVAILABLE');
  }
  samples++;if(rss!==null)peakRss=Math.max(peakRss,rss);
  availableLow=Math.min(availableLow,available);temperatureHigh=Math.max(temperatureHigh,temperature);
  const status=window.status();
  if(status.error)throw Error('CANDIDATE_CLOCK_UNAVAILABLE');
  // Normal window expiry is handled by the bounded round/sleep, not reported
  // as an external interruption merely because a monitor tick wins the race.
};
try{
  observe();
  directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-candidate-soak-'));
  // Direct child gets a kernel parent-death signal before exec; check the
  // expected parent afterward to close the pre-prctl ownership race.
  server=spawn('/usr/bin/setpriv',['--pdeathsig','KILL','--','/usr/bin/bash','-c',
    '[[ "$PPID" == "$1" ]] || exit 125; shift; exec "$@"',
    'chloq-candidate-owner',String(process.pid),process.execPath,'backend/server.js'],{cwd:root,env:{...process.env,
      CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:directory,CHLOQ_ARCHITECTURE_V2:'1',
      GEMINI_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
  server.stderr.resume();
  const port=await new Promise((resolve,reject)=>{
    let text='',timer,settled=false;
    const finish=(error,value)=>{
      if(settled)return;settled=true;clearTimeout(timer);
      server.stdout.removeListener('data',data);server.removeListener('error',errorEvent);
      server.removeListener('exit',exit);controller.signal.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve(value);
    };
    const data=chunk=>{text=(text+chunk).slice(-4096);const match=text.match(/localhost:(\d+)/);if(match)finish(null,Number(match[1]));};
    const errorEvent=()=>finish(Error('CANDIDATE_STARTUP_FAILED'));
    const exit=()=>finish(Error('CANDIDATE_STARTUP_EXIT'));
    const cancel=()=>finish(Error('CANDIDATE_STARTUP_ABORTED'));
    server.stdout.on('data',data);server.once('error',errorEvent);server.once('exit',exit);
    server.once('spawn',()=>{try{identity=processIdentity(server.pid);}catch{finish(Error('CANDIDATE_IDENTITY_UNAVAILABLE'));}});
    controller.signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(Error('CANDIDATE_STARTUP_TIMEOUT')),Math.min(10000,window.status().remainingMs));
    if(controller.signal.aborted)cancel();
  });
  server.stdout.resume();
  server.once('exit',()=>abort('CANDIDATE_SERVER_EXIT'));
  const sample=()=>{try{observe();}catch{safety='Candidate safety or observation stop';abort('CANDIDATE_SAFETY_STOP');}};
  sample();monitor=setInterval(sample,250);
  controller.signal.throwIfAborted();
  // No runner/check subprocesses: safety abort cancels fetch AND body reads.
  const summary=await runLiveSoak(minutes,{base:`http://127.0.0.1:${port}`,signal:controller.signal,window});
  process.exitCode=summary.failures||safety?1:0;
}catch{
  process.exitCode=interrupted?130:1;
  console.log(JSON.stringify({candidateError:'CANDIDATE_STOPPED_OR_FAILED',safety}));
}finally{
  clearInterval(monitor);abort('CANDIDATE_FINISHED');
  const confirmed=await stopOwnedChild(server,identity);
  if(confirmed&&directory)fs.rmSync(directory,{recursive:true,force:true});
  if(!confirmed)process.exitCode=1;
  const recovery={candidateSummary:true,code:process.exitCode??0,safety,cleanupConfirmed:confirmed,
    ownedServerPid:server?.pid??null,
    ...(confirmed?{}:{retainedDirectory:directory??null}),
    sampled:{samples,peakRssMiB:peakRss,availableLowMiB:Number.isFinite(availableLow)?availableLow:null,
      temperatureHighC:Number.isFinite(temperatureHigh)?temperatureHigh:null},
    scope:'Owned loopback candidate, isolated empty credential directory, fixed deterministic checks; not model reasoning'};
  process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);
  // A live ChildProcess otherwise keeps this supervisor alive forever. Exit
  // only after reporting unconfirmed cleanup/retained directory; the kernel
  // parent-death signal (or post-prctl parent check) then halts the owned child.
  if(!confirmed){
    // Public fixture metadata only. Recoverable even if a backpressured stdout
    // cannot flush before the bounded parent-death halt. Never request content.
    if(directory)try{fs.writeFileSync(path.join(directory,'cleanup-recovery.json'),JSON.stringify(recovery)+'\n',{flag:'wx',mode:0o600});}catch{}
    const deadline=setTimeout(()=>process.exit(1),250);
    process.stdout.write(JSON.stringify(recovery)+'\n',()=>{clearTimeout(deadline);process.exit(1);});
  }else console.log(JSON.stringify(recovery));
}
