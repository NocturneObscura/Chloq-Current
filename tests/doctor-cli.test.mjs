import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../scripts/doctor.mjs',import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:'/tmp',encoding:'utf8',timeout:10000,
  env:{...process.env,CHLOQ_LLAMA_BIN:'/nonexistent/SYNTHETIC_PATH_SECRET',CHLOQ_HOST:'127.0.0.1'}});

test('doctor JSON is one parseable redacted report from outside the checkout',()=>{
  const result=run('--json');
  assert.equal(result.status,2);assert.equal(result.stderr,'');
  const report=JSON.parse(result.stdout);
  assert.equal(report.schemaVersion,1);assert.equal(report.runtime.state,'missing');
  assert.equal(report.ready,false);assert.equal(report.reservationAcquired,false);
  assert.equal(result.stdout.includes('SYNTHETIC_PATH_SECRET'),false);
});
test('doctor documents help and refuses unsupported options without probing',()=>{
  const help=run('--help');assert.equal(help.status,0);assert.match(help.stdout,/doctor/);
  const invalid=run('--run-model');assert.equal(invalid.status,1);
  assert.match(invalid.stderr,/INVALID_ARGUMENT/);
});

test('Windows doctor reports the physical-memory snapshot while native execution stays blocked',()=>{
  const preload=`
    import os from 'node:os';
    import {syncBuiltinESMExports} from 'node:module';
    Object.defineProperty(process, 'platform', {value:'win32'});
    os.freemem=()=>2048*1024*1024;
    syncBuiltinESMExports();
  `;
  const r=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(preload),script,'--json','--profile','local','--tier','3B'],{
    cwd:'/tmp',encoding:'utf8',timeout:10000,
    env:{...process.env,CHLOQ_LLAMA_BIN:'/nonexistent/SYNTHETIC_PATH_SECRET',CHLOQ_HOST:'127.0.0.1'}
  });
  assert.equal(r.status,2,r.stderr);
  const report=JSON.parse(r.stdout);
  assert.equal(report.hardware.availableMb,2048);
  assert.equal(report.hardware.coldEstimateFits,false);
  assert.equal(report.hardware.temperatureC,null);
  assert.equal(report.hardware.admission,'not_attempted');
  assert.equal(report.localInferenceReady,false);
  assert.equal(report.reservationAcquired,false);
  assert.equal(report.checks.find(check=>check.id==='platform').reason,'UNSUPPORTED_PLATFORM');
  assert.equal(report.checks.find(check=>check.id==='native_process_control').reason,'NATIVE_PROCESS_CONTROL_UNAVAILABLE');
});
