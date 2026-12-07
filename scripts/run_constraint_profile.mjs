#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {profileSpec,containerArguments,assertOwnedInspection,PROFILE_TESTS,RECEIPT_MARKER} from './lib/constraint_profile.mjs';

// No network, model assets, native runtime, credentials or application defaults.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dockerEnv={...process.env};
for(const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH','DOCKER_API_VERSION','DOCKER_CUSTOM_HEADERS'])delete dockerEnv[key];
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
let cancelled=false,active=null;
function cancel(){cancelled=true;active?.kill('SIGKILL');}
process.on('SIGTERM',cancel);process.on('SIGINT',cancel);

function command(binary,args,{timeoutMs=10000,ignoreCancel=false}={}) {
  return new Promise((resolve,reject)=>{
    if(cancelled&&!ignoreCancel)return reject(Error('CONSTRAINT_CANCELLED'));
    const child=spawn(binary,args,{env:dockerEnv,stdio:['ignore','pipe','pipe']});
    // Later interrupts cancel work, never the bounded exact-owned cleanup.
    if(!ignoreCancel)active=child;
    let stdout='',stderr='',size=0,limit=null;
    const stop=reason=>{limit=reason;child.kill('SIGKILL');};
    const timer=setTimeout(()=>stop('CONSTRAINT_COMMAND_DEADLINE'),timeoutMs);
    const collect=(which,b)=>{
      size+=b.length;if(size>8*1024**2){stop('CONSTRAINT_COMMAND_OUTPUT_LIMIT');return;}
      if(which==='stdout')stdout+=b;else stderr+=b;
    };
    child.stdout.on('data',b=>collect('stdout',b));child.stderr.on('data',b=>collect('stderr',b));
    child.once('error',error=>{clearTimeout(timer);if(active===child)active=null;reject(error);});
    child.once('close',(code,signal)=>{clearTimeout(timer);if(active===child)active=null;resolve({code,signal,stdout,stderr,limit});});
  });
}
const docker=(args,options)=>command('docker',['--host=unix:///var/run/docker.sock',...args],options);
function success(result) {
  if(result.code!==0||result.signal||result.limit)throw Error(result.limit??('CONSTRAINT_COMMAND_FAILED: '+result.stderr.trim().slice(0,2000)));
  return result.stdout.trim();
}
function write(file,value){fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});}

function stagePublicFiles(directory) {
  const baseline=JSON.parse(fs.readFileSync(path.join(root,'docs/documentation-baseline.json'),'utf8'));
  const backend=Object.keys(baseline.sources).filter(x=>/^backend\/[A-Za-z0-9_/-]+\.(js|json)$/.test(x));
  const names=[...backend,'package.json',...PROFILE_TESTS,'tests/fixtures/project-memory-cases.json','scripts/lib/constraint_profile.mjs'];
  const files=[];
  for(const name of names) {
    const file=path.join(root,name),relative=path.relative(root,file);
    if(relative!==name||relative.startsWith('..'))throw Error('CONSTRAINT_STAGE_PATH');
    // Check every component, not only the final file, before opening public code.
    let current=root;
    for(const part of name.split('/')){current=path.join(current,part);if(fs.lstatSync(current).isSymbolicLink())throw Error('CONSTRAINT_STAGE_SYMLINK');}
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    let bytes;
    try {
      const stat=fs.fstatSync(fd);
      if(!stat.isFile()||stat.size>1024**2)throw Error('CONSTRAINT_STAGE_FILE');
      bytes=fs.readFileSync(fd);if(bytes.length!==stat.size)throw Error('CONSTRAINT_STAGE_CHANGED');
    } finally {fs.closeSync(fd);}
    const hash=sha(bytes);
    if(name.startsWith('backend/')&&hash!==baseline.sources[name])throw Error('CONSTRAINT_STAGE_UNREVIEWED');
    const destination=path.join(directory,name);fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});
    fs.writeFileSync(destination,bytes,{flag:'wx',mode:0o400});files.push({name,bytes:bytes.length,sha256:hash});
  }
  return files;
}
async function inspect(id,nonce,ignoreCancel=false) {
  const value=JSON.parse(success(await docker(['inspect',id],{ignoreCancel})));
  if(!Array.isArray(value)||value.length!==1)throw Error('CONSTRAINT_INSPECTION_INVALID');
  assertOwnedInspection(value[0],id,nonce);return value[0];
}
function safeInspect(info) {
  // Inspect contains proxy defaults; persist a selected metadata-only projection.
  return {id:info.Id,image:info.Image,state:info.State,
    limits:{memoryBytes:info.HostConfig.Memory,memorySwapBytes:info.HostConfig.MemorySwap,nanoCpus:info.HostConfig.NanoCpus,
      pidsLimit:info.HostConfig.PidsLimit,network:info.HostConfig.NetworkMode,readOnlyRoot:info.HostConfig.ReadonlyRootfs,
      privileged:info.HostConfig.Privileged,capDrop:info.HostConfig.CapDrop,securityOpt:info.HostConfig.SecurityOpt}};
}
async function runContainer({artifact,stage,image,nonce,cpus,mode,runs}) {
  const spec=profileSpec(cpus,mode),name='chloq-constraint-'+nonce+'-'+mode,cid=path.join(artifact,mode+'.cid');
  const record={mode,spec,ok:false,cleanup:{confirmed:false},id:null};
  // Retain ownership/status even when a later per-run evidence write fails.
  runs.push(record);
  try {
    const args=containerArguments({name,nonce,stage,image,spec});args.splice(1,0,'--cidfile='+cid);
    const created=await docker(args);
    // Capture ID even if create response was lost; never claim authority by name.
    if(fs.existsSync(cid))record.id=fs.readFileSync(cid,'utf8').trim();
    write(path.join(artifact,mode+'-create.json'),created);success(created);
    if(!/^[a-f0-9]{64}$/.test(record.id??''))throw Error('CONSTRAINT_CONTAINER_ID_UNKNOWN');
    const before=await inspect(record.id,nonce);record.created=safeInspect(before);
    const run=await docker(['start','--attach',record.id],{timeoutMs:spec.deadlineMs});
    write(path.join(artifact,mode+'-stdout.log'),run.stdout);write(path.join(artifact,mode+'-stderr.log'),run.stderr);
    record.command={code:run.code,signal:run.signal,limit:run.limit};
    record.finished=safeInspect(await inspect(record.id,nonce,true));
    const receipts=run.stdout.split('\n').filter(line=>line.startsWith(RECEIPT_MARKER));
    if(receipts.length!==1)throw Error('CONSTRAINT_RECEIPT_MISSING');
    record.observation=JSON.parse(receipts[0].slice(RECEIPT_MARKER.length));
    if(cancelled||run.code!==0||run.signal||run.limit||record.finished.state.Running
      ||record.finished.state.ExitCode!==0||record.observation.ok!==true)throw Error('CONSTRAINT_RUN_FAILED');
    record.ok=true;
  } catch(error) {record.error=String(error.message);}
  finally {
    // A create/CLI failure can still leave its own cidfile. No name-based signal.
    if(!record.id&&fs.existsSync(cid))record.id=fs.readFileSync(cid,'utf8').trim();
    if(record.id) {
      try {
        let info=await inspect(record.id,nonce,true);
        if(info.State.Running){success(await docker(['kill','--signal=KILL',record.id],{ignoreCancel:true}));info=await inspect(record.id,nonce,true);}
        if(info.State.Running)throw Error('CONSTRAINT_STOP_UNCONFIRMED');
        record.cleanup.stoppedState=safeInspect(info);
        // Persist lifecycle evidence before removal. No --rm or broad prune.
        write(path.join(artifact,mode+'-before-removal.json'),record);
        success(await docker(['rm',record.id],{ignoreCancel:true}));
        const remaining=success(await docker(['container','ls','--all','--no-trunc','--filter','id='+record.id,'--format','{{.ID}}'],{ignoreCancel:true}));
        if(remaining)throw Error('CONSTRAINT_REMOVAL_UNCONFIRMED');
        record.cleanup.confirmed=true;
      } catch(error) {record.cleanup.error=String(error.message);record.ok=false;}
    } else {record.cleanup.error='CONSTRAINT_CREATE_ID_UNKNOWN; creation/cleanup unconfirmed';record.ok=false;}
    try{write(path.join(artifact,mode+'-result.json'),record);}
    catch(error){
      record.ok=false;record.evidenceError=String(error.message);
      console.error('CONSTRAINT_EVIDENCE_INCOMPLETE container='+record.id+'; '+record.evidenceError);
    }
  }
  return record;
}
async function main() {
  const argv=process.argv.slice(2);
  if(argv.length===1&&argv[0]==='--help') {
    console.log('Usage: node scripts/run_constraint_profile.mjs [--cpus=2|4]\nOpt-in software-only Docker diagnostic; requires an already-local node:24-bookworm-slim image. No image pull, models, providers or laptop-equivalence claim. Receipts saved in a new private /tmp directory.');return;
  }
  if(argv.length>1||(argv.length===1&&!/^--cpus=[24]$/.test(argv[0])))throw Error('Usage: --cpus=2|4 only');
  const cpus=argv.length?Number(argv[0].slice(7)):2;
  const artifact=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-constraint-'));fs.chmodSync(artifact,0o700);
  console.log('Constraint evidence: '+artifact);
  const receipt={version:1,startedAt:new Date().toISOString(),ok:false,cpus,modelInference:'not_attempted',
    scope:'CPU-time and application-memory budgets; not ASUS speed, thermals, model quality or deployment acceptance.',runs:[]};
  try {
    if(process.platform!=='linux'||process.getuid()!==1000)throw Error('CONSTRAINT_REQUIRES_LINUX_UID1000');
    const version=JSON.parse(success(await docker(['version','--format','{{json .Server}}'])));
    receipt.docker={version:version.Version,apiVersion:version.ApiVersion};
    const image=JSON.parse(success(await docker(['image','inspect','node:24-bookworm-slim','--format','{{json .Id}}'])));
    if(!/^sha256:[a-f0-9]{64}$/.test(image))throw Error('CONSTRAINT_IMAGE_ID_INVALID');receipt.image=image;
    const git=await command('git',['-C',root,'rev-parse','HEAD']);receipt.sourceCommit=success(git);
    receipt.workingTreeDirty=Boolean(success(await command('git',['-C',root,'status','--porcelain'])));
    receipt.supervisor={file:'scripts/run_constraint_profile.mjs',sha256:sha(fs.readFileSync(fileURLToPath(import.meta.url))),
      node:process.version,argv};
    const stage=path.join(artifact,'public-code');fs.mkdirSync(stage,{mode:0o700});
    receipt.stagedFiles=stagePublicFiles(stage);
    write(path.join(artifact,'inputs.json'),{image,sourceCommit:receipt.sourceCommit,supervisor:receipt.supervisor,stagedFiles:receipt.stagedFiles});
    const nonce=crypto.randomBytes(16).toString('hex');
    for(const mode of ['software','oom-control']) {
      const result=await runContainer({artifact,stage,image,nonce,cpus,mode,runs:receipt.runs});
      if(!result.ok)throw Error('CONSTRAINT_'+mode.toUpperCase()+'_FAILED');
    }
    if(cancelled)throw Error('CONSTRAINT_CANCELLED');receipt.ok=true;
  } catch(error) {receipt.error=String(error.message);process.exitCode=1;}
  finally {receipt.finishedAt=new Date().toISOString();write(path.join(artifact,'receipt.json'),receipt);
    console.log('Result: '+(receipt.ok?'PASS':'FAILED')+'; '+path.join(artifact,'receipt.json'));}
}
await main().catch(error=>{console.error(String(error.message));process.exitCode=1;});
