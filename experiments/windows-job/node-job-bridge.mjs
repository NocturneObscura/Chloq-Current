import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {closeSync,lstatSync,mkdtempSync,openSync,readFileSync,rmSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

function checkLabels(phase, reason) {
  assert.ok((['suspended','running'].includes(phase) && ['stop','eof'].includes(reason)) ||
    (phase==='pre-ready' && reason==='eof'));
}

export function createReceipt(phase, reason) {
  checkLabels(phase, reason);
  const preReady=phase==='pre-ready';
  const first=preReady?'pre-ready-barrier':'ready';
  const lines=[
    JSON.stringify({event:first,phase,active:phase==='running'?2:1}),
    JSON.stringify({event:'clean',phase,reason,active:0,canary:true,
      ...(preReady?{originalSignaled:true}:{})}),
  ];
  let step=0, failed=false;
  return {
    accept(line) {
      if(failed||step>=lines.length||line!==lines[step]) {
        failed=true;
        throw Error('INVALID_PROBE_RECEIPT');
      }
      return [preReady?'barrier':'ready','clean'][step++];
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
  // The observer owns the receipt file. Only this Node controller holds the
  // helper's lifetime writer; the published C++ fixture must not leak it.
  const helper=spawn(fixture,['--node-lifetime',phase],{
    stdio:['pipe','inherit','inherit'],windowsHide:true,detached:true,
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
  const directory=mkdtempSync(path.join(env.RUNNER_TEMP,'chloq-lifetime-'));
  const receiptPath=path.join(directory,'receipt.jsonl');
  const out=openSync(receiptPath,'wx');
  let child, issued=false, exited=null, processError=null, clean=false, seen=0, finished=false;
  try {
    try {
      // A private per-trial file keeps the receipt channel independent of
      // Node process exit and of libuv child stdout-pipe close semantics.
      child=spawn(process.execPath,[entry,'--controller',phase,reason],{
        stdio:['pipe',out,'inherit'],windowsHide:true,env,
      });
    } finally {closeSync(out);}
    child.once('error',error=>{processError=error;});
    child.stdin.on('error',error=>{if(reason!=='eof'||!issued)processError=error;});
    child.once('exit',(code,signal)=>{exited={code,signal};});
    const deadline=performance.now()+15000;
    while(performance.now()<deadline) {
      if(processError)throw processError;
      assert.ok(lstatSync(receiptPath).size<=512,'oversized receipt');
      const raw=readFileSync(receiptPath,'utf8');
      assert.ok(Buffer.byteLength(raw)<=512,'oversized receipt');
      const lines=raw.split('\n');
      const pending=lines.pop();
      assert.ok(lines.length>=seen,'receipt regressed');
      for(const record of lines.slice(seen)) {
        const event=receipt.accept(record.replace(/\r$/,''));
        if(event==='ready'||event==='barrier') {
          assert.equal(issued,false);
          issued=true;
          if(reason==='stop')child.stdin.end('S');
          else assert.equal(child.kill(),true,'exact Node controller did not accept termination');
        } else clean=true;
      }
      seen=lines.length;
      if(clean&&exited) {
        assert.ok(issued&&pending.length===0&&receipt.finish(),'unknown cleanup');
        if(reason==='eof')assert.deepEqual(exited,{code:null,signal:'SIGTERM'});
        else assert.deepEqual(exited,{code:0,signal:null});
        finished=true;
        return {phase,reason,processTree:'drained',canary:'alive'};
      }
      if(exited&&!issued)throw Error('CONTROLLER_EXITED_BEFORE_HANDOFF');
      if(exited&&reason==='stop'&&exited.code!==0)throw Error('CONTROLLER_STOP_FAILED');
      await delay(10);
    }
    throw Error(`LIFETIME_TRIAL_TIMEOUT phase=${phase} reason=${reason} barrierObserved=${issued} exited=${exited!==null} clean=${clean}`);
  } finally {
    if(child&&child.exitCode===null&&child.signalCode===null)child.kill();
    child?.stdin.destroy();
    // On failure retain only the synthetic fixture evidence in runner temp.
    if(finished)rmSync(directory,{recursive:true,force:true});
  }
}

async function main(args) {
  assert.equal(process.platform,'win32','real Windows runner required');
  if(args[0]==='--controller'&&args.length===3){controller(args[1],args[2]);return;}
  assert.equal(args.length,0,'unexpected arguments');
  for(const [phase,reason] of [['running','stop'],['pre-ready','eof'],['suspended','eof'],['running','eof'],['running','stop']])
    console.log(JSON.stringify(await trial(phase,reason)));
}
if(process.argv[1]&&path.resolve(process.argv[1])===entry)await main(process.argv.slice(2));
