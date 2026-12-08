import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, readdirSync, realpathSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

assert.equal(process.platform, 'win32');
assert.equal(process.arch, 'x64');
const pin = process.argv[2];
assert.equal(process.argv.length, 3);
assert.match(pin, /^[a-f0-9]{64}$/);
const temp = realpathSync(process.env.RUNNER_TEMP);
const file = path.join(temp, 'chloq-private-shell-win-x64-unsigned.exe');
assert.ok(lstatSync(file).isFile() && !lstatSync(file).isSymbolicLink());
const digest = () => createHash('sha256').update(readFileSync(file)).digest('hex');
assert.equal(digest(), pin);
const parent = path.join(os.homedir(), 'AppData', 'Local');
const stages = () => readdirSync(parent).filter(s => s.startsWith('CHLOQ-Private-Shell-')).sort();
const initial = stages();
const checker = fileURLToPath(new URL('./assert-private-acl.ps1',import.meta.url));
const pwsh = process.env.CHLOQ_TEST_PWSH;
assert.ok(pwsh && path.isAbsolute(pwsh));
function verifyAcl(mode, directory) {
  const report = spawnSync(pwsh,['-NoProfile','-NonInteractive','-File',checker,'-Mode',mode,'-Path',directory],
    {timeout:4000,windowsHide:true,stdio:'inherit'});
  assert.equal(report.status,0,'private ACL check failed');
}
verifyAcl('parent',parent);

function run(args) {
  assert.equal(digest(), pin);
  const env = Object.fromEntries(['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE']
    .filter(key => process.env[key]).map(key => [key,process.env[key]]));
  env.CHLOQ_HOST = '0.0.0.0';
  env.CHLOQ_PORT = '11111';
  env.GEMINI_API_KEY = 'not-a-live-key';
  const child = spawn(file,args,{env,cwd:temp,stdio:['pipe','pipe','pipe'],windowsHide:true});
  let log = '', errors = '';
  child.stdout.setEncoding('utf8').on('data', s => {log += s; if(log.length>8192)child.kill();});
  child.stderr.setEncoding('utf8').on('data', s => {errors += s; if(errors.length>8192)child.kill();});
  const closed = new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));});
  child.stdin.on('error',()=>{});
  return {child,closed,stdout:()=>log,stderr:()=>errors};
}
async function waitClose(fixture) {
  const r=await Promise.race([fixture.closed,delay(5000,null,{ref:false})]);
  return r;
}
const refused = run([]);
refused.child.stdin.end();
assert.deepEqual(await waitClose(refused),{code:1,signal:null});
assert.match(refused.stderr(),/^SHELL_EXPLICIT_CONSENT_REQUIRED\s*$/);
assert.equal(refused.stdout(),'');
assert.deepEqual(stages(),initial);

const fixture = run(['--run-private-shell']);
try {
  let address;
  for(let n=0;n<150;n++) {
    address=/http:\/\/localhost:(\d+)/.exec(fixture.stdout());
    if(address || fixture.child.exitCode!==null || fixture.child.signalCode!==null)break;
    await delay(50);
  }
  assert.ok(address,JSON.stringify({output:fixture.stdout(),error:fixture.stderr()}));
  assert.match(fixture.stdout(),/"mode":"software_only"/);
  assert.match(fixture.stdout(),/"host":"127\.0\.0\.1","inference":false/);
  assert.notEqual(address[1],'11111');
  const fresh = stages().filter(s=>!initial.includes(s));
  assert.equal(fresh.length,1);
  verifyAcl('staged',path.join(parent,fresh[0]));
  const bindCheck = fileURLToPath(new URL('./assert-loopback.ps1',import.meta.url));
  const proof = spawnSync(pwsh,['-NoProfile','-NonInteractive','-File',bindCheck,
    '-ProcessId',String(fixture.child.pid),'-Port',address[1]],{timeout:5000,windowsHide:true,stdio:'inherit'});
  assert.equal(proof.status,0,'Windows socket ownership or loopback check failed');
  const url='http://127.0.0.1:'+address[1];
  const request=(target,body)=>fetch(url+target,{signal:AbortSignal.timeout(4000),...(body ? {
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
  } : {})});
  const ui=await request('/');
  assert.equal(ui.status,200); assert.match(await ui.text(),/CHLOQ/);
  const script=await request('/app.js');
  assert.equal(script.status,200); assert.match(script.headers.get('content-type'),/^text\/javascript/);
  // Fully consume the response before asking the server to close. An unread
  // response can leave an active socket; a status/header match alone is not a
  // completed HTTP exchange and must not stand in for checking the payload.
  const scriptBody=Buffer.from(await script.arrayBuffer());
  assert.equal(scriptBody.length,80818);
  assert.equal(createHash('sha256').update(scriptBody).digest('hex'),
    'b3d522fad6d209f54737f8d419c3740ff1c18a726e23c482ad89be1f87881d6b');
  const privateCloud=await request('/api/orchestrate',{prompt:'Local only',executionMode:'cloud',outboundPermissions:{cloud:false,web:false}});
  assert.equal(privateCloud.status,403);
  assert.equal((await privateCloud.json()).error,'OUTBOUND_CLOUD_DENIED');
  const grantedCloud=await request('/api/orchestrate',{prompt:'Test disabled cloud',executionMode:'cloud',outboundPermissions:{cloud:true,web:true}});
  assert.equal(grantedCloud.status,503);
  assert.equal((await grantedCloud.json()).error,'OUTBOUND_CONFIG_DENIED');
  const hardware = await request('/api/metrics');
  assert.equal(hardware.status,200);
  const metrics = await hardware.json();
  for(const field of ['cpu_temp_celsius','battery_percent','is_plugged_in']) assert.equal(metrics[field],null);
  for(const type of ['cpu_temperature','battery','power']) assert.equal(metrics.metric_sources[type].status,'unavailable');
  const local=await request('/api/execute-task',{taskId:1,description:'hello',hub:'local',selected_model:'local:greeting-rule',outboundPermissions:{cloud:false,web:false}});
  assert.equal(local.status,200); assert.equal((await local.json()).llm_inference,false);

  fixture.child.stdin.write('S');
  const ended = await waitClose(fixture);
  assert.ok(ended, JSON.stringify({phase:'stop-timeout',exitCode:fixture.child.exitCode,signalCode:fixture.child.signalCode,stdout:fixture.stdout(),stderr:fixture.stderr()}));
  assert.deepEqual(ended,{code:0,signal:null});
  const phaseProbe = fixture.stderr().split(/\r?\n/).filter(line => line.includes('"event":"private_shell_shutdown_phase"')).map(line=>JSON.parse(line));
  assert.ok(phaseProbe.some(row=>row.phase==='app-handler-entered'));
  assert.ok(phaseProbe.some(row=>row.phase==='http-callback'&&row.outcome==='closed'));
  assert.ok(phaseProbe.some(row=>row.phase==='exit-code-set'&&row.outcome==='clean'));
  assert.match(fixture.stdout(),/"event":"private_shell_stop","reason":"explicit"/);
  assert.deepEqual(stages(),initial);
  await assert.rejects(request('/'));
  console.log(JSON.stringify({scope:'software-shell-only',platform:'win32',appStartedFromExe:true,
    loopbackUi:true,exactLoopbackSocket:true,privateCloudDenied:true,explicitCloudDenied:true,deterministicLocalText:true,
    childPathOmitted:true,gracefulStopAndStageCleanup:true,shutdownPhaseTelemetry:true,optionalWmiDisabled:true,nativeInference:'not_tested',release:'blocked'}));
} finally {
  if(fixture.child.exitCode===null && fixture.child.signalCode===null)fixture.child.kill();
}
