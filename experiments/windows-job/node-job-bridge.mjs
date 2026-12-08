import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {lstatSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

function checkLabels(phase, reason) {
  assert.ok(['suspended','running'].includes(phase) && ['stop','eof'].includes(reason));
}

export function createReceipt(phase, reason) {
  checkLabels(phase, reason);
  const lines=[
    JSON.stringify({event:'ready',phase,active:phase==='suspended'?1:2}),
    JSON.stringify({event:'clean',phase,reason,active:0,canary:true}),
  ];
  let step=0, failed=false;
  return {
    accept(line) {
      if(failed||step>=lines.length||line!==lines[step]) {
        failed=true;
        throw Error('INVALID_PROBE_RECEIPT');
      }
      return ['ready','clean'][step++];
    },
    finish:()=>step===lines.length&&!failed
  };
}

const entry=fileURLToPath(import.meta.url);
function controller(phase, reason) {
  checkLabels(phase,reason);
  assert.ok(path.isAbsolute(process.env.RUNNER_TEMP??''),'missing runner temp');
  const fixture=path.join(process.env.RUNNER_TEMP,'chloq-job-probe.exe');
  assert.ok(lstatSync(fixture).isFile(),'missing regular inert process fixture');
  // The observer owns the receipt reader. Only this Node controller holds the
  // helper's lifetime writer; the published C++ fixture must not leak it.
  const helper=spawn(fixture,['--node-lifetime',phase],{
    stdio:['pipe','inherit','inherit'],windowsHide:true,
  });
  helper.once('error',()=>{process.exitCode=1;process.stdin.pause();});
  helper.stdin.on('error',()=>{process.exitCode=1;process.stdin.pause();});
  helper.once('close',(code,signal)=>{
    process.stdin.pause();
    if(code!==0||signal!==null)process.exitCode=1;
  });
  if(reason==='stop') {
    process.stdin.once('data',data=>{
      process.stdin.pause();
      if(data.length!==1||data[0]!==83){process.exitCode=1;helper.stdin.destroy();return;}
      helper.stdin.end(data);
    });
    process.stdin.resume();
  }
}

async function trial(phase,reason) {
  const receipt=createReceipt(phase,reason);
  const env=Object.fromEntries(['PATH','SystemRoot','WINDIR','TEMP','TMP','RUNNER_TEMP']
    .filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  const child=spawn(process.execPath,[entry,'--controller',phase,reason],{
    stdio:['pipe','pipe','inherit'],windowsHide:true,env,
  });
  return new Promise((resolve,reject)=>{
    let issued=false, pending='', total=0, exited=null, settled=false;
    function fail(error) {
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      if(child.exitCode===null&&child.signalCode===null)child.kill();
      child.stdin.destroy();
      reject(error);
    }
    const timer=setTimeout(()=>fail(Error('LIFETIME_TRIAL_TIMEOUT')),15000);
    child.once('error',fail);
    child.stdin.on('error',e=>{if(reason!=='eof'||!issued)fail(e);});
    child.once('exit',(code,signal)=>{exited={code,signal};});
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      if(settled)return;
      try {
        total+=Buffer.byteLength(chunk);
        assert.ok(total<=512,'oversized receipt');
        pending+=chunk;
        for(let n;(n=pending.indexOf('\n'))!==-1;) {
          const line=pending.slice(0,n).replace(/\r$/,'');
          pending=pending.slice(n+1);
          const event=receipt.accept(line);
          if(event==='ready') {
            assert.equal(issued,false);
            issued=true;
            if(reason==='stop')child.stdin.end('S');
            else assert.equal(child.kill(),true,'exact Node controller did not accept termination');
          }
        }
      } catch(error){fail(error);}
    });
    child.once('close',()=>{
      if(settled)return;
      try {
        assert.ok(issued&&exited&&pending.length===0&&receipt.finish(),'unknown cleanup');
        if(reason==='eof')assert.deepEqual(exited,{code:null,signal:'SIGTERM'});
        else assert.deepEqual(exited,{code:0,signal:null});
        settled=true;
        clearTimeout(timer);
        resolve({phase,reason,processTree:'drained',canary:'alive'});
      } catch(error){fail(error);}
    });
  });
}

async function main(args) {
  assert.equal(process.platform,'win32','real Windows runner required');
  if(args[0]==='--controller'&&args.length===3){controller(args[1],args[2]);return;}
  assert.equal(args.length,0,'unexpected arguments');
  for(const [phase,reason] of [['running','stop'],['suspended','eof'],['running','eof'],['running','stop']])
    console.log(JSON.stringify(await trial(phase,reason)));
}
if(process.argv[1]&&path.resolve(process.argv[1])===entry)await main(process.argv.slice(2));
