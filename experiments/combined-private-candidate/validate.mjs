import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';

const expected={archive:'9ad3df339846b392230ef2db2c5f9f0a89c563223f5327bdc385daa510fbc816',manifest:'9b8e56e6bd4836d5080599b226fe57212121a18763ec39344e66bb11bdfb0848',revision:'e7c1f5032ec0b327ee01a92699a85439585c0a81'};
const driverDigest='110e2c3f34e06304a6f88aa90f9f6e5c4865e1e127e4dd5c381463153c8f0437';
const here=path.dirname(fileURLToPath(import.meta.url));
const fail=code=>Object.assign(new Error(code),{code});
const result={schemaVersion:1,source:expected.revision,archiveVerified:false,diagnostic:null,hostCandidate:false,appStarted:false,nativeDiagnostic:null,appShutdown:'not_started',preflightRuntimeHashMatched:false,executedRuntimeIdentity:'not_observed',nativeCleanup:'not_observed',backendEgress:'not_observed',releaseGate:'not_certified'};
const args=process.argv.slice(2);
if(args.length===1&&['--help','-h'].includes(args[0])){
  console.log('node validate.mjs /absolute/preview.tar.gz [--native /absolute/reviewed-runtime /absolute/model-directory EXPECTED_RUNTIME_SHA256]');
  process.exit(0);
}
let root,child,exited,driver;
let interrupted=false;
const stopRequest=()=>{
  interrupted=true;
  if(driver?.exitCode===null&&driver?.signalCode===null)driver.kill('SIGTERM');
};
process.on('SIGINT',stopRequest);
process.on('SIGTERM',stopRequest);
const requireNotInterrupted=()=>{if(interrupted)throw fail('VALIDATION_INTERRUPTED');};
async function run(){
  if(process.platform!=='linux') throw fail('LINUX_REQUIRED');
  const native=args[1]==='--native';
  if((!native&&args.length!==1)||(native&&args.length!==5)||!path.isAbsolute(args[0]??'')||
    (native&&(!path.isAbsolute(args[2])||!path.isAbsolute(args[3])||!(/^[a-f0-9]{64}$/).test(args[4]))))throw fail('INVALID_ARGUMENTS');
  const archive=args[0],info=fs.lstatSync(archive);
  if(!info.isFile()||info.size<=0||info.size>2*1024*1024)throw fail('INVALID_ARCHIVE');
  const bytes=fs.readFileSync(archive);
  if(createHash('sha256').update(bytes).digest('hex')!==expected.archive)throw fail('ARCHIVE_SHA256_MISMATCH');
  result.archiveVerified=true;
  root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-validation-'));
  const payload=path.join(root,'payload'); fs.mkdirSync(payload,{mode:0o700});
  const tar=spawnSync('/usr/bin/tar',['-xz','--same-permissions','--no-same-owner','-C',payload],{input:bytes,timeout:12000,maxBuffer:262144});
  if(tar.status!==0)throw fail('ARCHIVE_EXTRACT_FAILED');
  const env={PATH:'/usr/bin:/bin',HOME:root,USERPROFILE:root,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_REQUEST_BUDGET_MS:'45000',
    CHLOQ_KEYSTORE_DIR:path.join(root,'keys'),CHLOQ_PROJECT_MEMORY_DIR:path.join(root,'projects'),
    ...(native?{CHLOQ_LLAMA_BIN:args[2],CHLOQ_MODEL_DIR:args[3]}:{})};
  const exec=(file,argv,timeout)=>spawnSync(process.execPath,[file,...argv],{cwd:payload,env,encoding:'utf8',timeout,maxBuffer:262144});
  const verify=exec('scripts/verify_local_release.mjs',['--directory',payload,'--expected-manifest-sha256',expected.manifest],12000);
  if(verify.status!==0||JSON.parse(verify.stdout).sourceRevision!==expected.revision)throw fail('PAYLOAD_VERIFICATION_FAILED');
  const doctor=exec('scripts/doctor.mjs',['--profile','local','--tier','3B','--json'],12000);
  if(![0,2].includes(doctor.status)) throw fail('DOCTOR_FAILED');
  const infoDoc=JSON.parse(doctor.stdout);
  const {hardware,configuration,runtime,model,checks=[]}=infoDoc;
  result.diagnostic={platform:checks.find(c=>c.id==='platform')?.status??null,
    processControl:checks.find(c=>c.id==='native_process_control')?.status??null,
    temperatureC:hardware?.temperatureC??null,availableMb:hardware?.availableMb??null,
    hardwareReason:hardware?.reason??null,runtime:runtime?.state??null,runtimeHold:runtime?.hold??null,
    model:model?.state??null};
  const d=result.diagnostic;
  // Doctor reports observations only and intentionally does not confer launch authority.
  const measured=d.platform==='supported'&&d.processControl==='present'&&configuration?.state==='valid'&&
    Number.isFinite(d.temperatureC)&&d.temperatureC>0&&d.temperatureC<hardware.temperatureLimitC&&
    Number.isFinite(d.availableMb)&&hardware.coldEstimateFits===true&&d.hardwareReason===null;
  result.hostCandidate=measured;
  if(!native)return;
  if(!measured)throw fail('NATIVE_ENVIRONMENT_NOT_ELIGIBLE');
  if(runtime?.state!=='present'||runtime?.identityObserved!==true||runtime?.hold||
    model?.state!=='present_unverified')throw fail('RUNTIME_OR_MODEL_NOT_PREPARED');
  const driverFile=path.join(here,'native_note_trial.mjs');
  if(createHash('sha256').update(fs.readFileSync(driverFile)).digest('hex')!==driverDigest)throw fail('DRIVER_SHA256_MISMATCH');
  const {boundedRuntimeIdentity}=await import(pathToFileURL(path.join(payload,'scripts/lib/trial_runtime_gate.mjs')).href);
  if(boundedRuntimeIdentity(args[2])!==args[4])throw fail('RUNTIME_SHA256_MISMATCH');
  result.preflightRuntimeHashMatched=true;
  if(exec('scripts/verify_models.mjs',['--tier','3B'],60000).status!==0)throw fail('MODEL_VERIFICATION_FAILED');
  // Abort if a different local service owns the registered model port. The app
  // still independently enforces its actual ownership/admission policy.
  const probe=net.createServer();
  await new Promise((resolve,reject)=>{probe.once('error',()=>reject(fail('RUNTIME_PORT_NOT_EXCLUSIVE')));probe.listen({host:'127.0.0.1',port:8080,exclusive:true},()=>probe.close(error=>error?reject(error):resolve()));});
  requireNotInterrupted();
  child=spawn(process.execPath,['scripts/start_local_preview.mjs'],{cwd:payload,env,stdio:['ignore','pipe','ignore']});
  exited=new Promise(resolve=>{child.once('error',()=>resolve({code:null}));child.once('exit',(code,signal)=>resolve({code,signal}));});
  let output='',port;
  child.stdout.setEncoding('utf8').on('data',data=>{output=(output+data).slice(-4096);port??=/running at http:\/\/localhost:(\d+)/.exec(output)?.[1];});
  const deadline=Date.now()+12000;
  while(!interrupted&&!port&&Date.now()<deadline&&child.exitCode===null&&child.signalCode===null)await sleep(40);
  requireNotInterrupted();
  if(!port)throw fail('APP_STARTUP_FAILED');
  result.appStarted=true;
  const trial=await new Promise(resolve=>{
    driver=spawn(process.execPath,[driverFile,'http://127.0.0.1:'+port],
      {cwd:payload,env,stdio:['ignore','pipe','ignore']});
    let stdout='';
    const timer=setTimeout(()=>driver.kill('SIGKILL'),65000);
    driver.stdout.setEncoding('utf8').on('data',data=>{
      stdout+=data;
      if(stdout.length>262144)driver.kill('SIGKILL');
    });
    driver.once('error',()=>{clearTimeout(timer);resolve({status:null,stdout});});
    driver.once('close',status=>{clearTimeout(timer);resolve({status,stdout});});
  });
  if(trial.stdout){ try{result.nativeDiagnostic=JSON.parse(trial.stdout);}catch{} }
  requireNotInterrupted();
  const observation=result.nativeDiagnostic;
  if(trial.status!==0||observation?.scope!=='native-note-http-diagnostic'||observation.status!=='exact_http_answer'||
     observation.exactPass!==true||observation.approvedRevisionMatched!==true||observation.budgetMs!==45000||
     observation.modelId!=='smollm3-3b'||!Number.isFinite(observation.totalMs)||observation.totalMs<0||observation.totalMs>45000)
    throw fail('NATIVE_DIAGNOSTIC_INCOMPLETE');
}
try{await run();}catch(error){result.error=/^[A-Z0-9_]+$/.test(error?.code??'')?error.code:'VALIDATION_FAILED';process.exitCode=2;}
finally{
  if(child){
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
    const stopped=await Promise.race([exited,sleep(8000,null,{ref:false})]);
    if(stopped?.code===0)result.appShutdown='graceful';
    else{
      result.appShutdown='unconfirmed';process.exitCode=2;
      // Don't kill a different process, delete a native owner receipt, or
      // report native cleanup merely because the Node listener disappeared.
      child.stdout.destroy();child.unref();
    }
    // Native ownership artifacts/quarantine and isolated test logs are not
    // removed automatically. They can be inspected privately after validation.
    result.scratchDirectory=root;
  }else if(root){fs.rmSync(root,{recursive:true,force:true});}
  process.off('SIGINT',stopRequest);
  process.off('SIGTERM',stopRequest);
  console.log(JSON.stringify(result,null,2));
}
