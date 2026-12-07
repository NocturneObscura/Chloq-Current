import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {processIdentity,sameProcess} from '../backend/processIdentity.js';
const syntheticEnvironment=directory=>({...process.env,TMPDIR:directory,
  NODE_OPTIONS:`--import=${new URL('./fixtures/soak-hardware.mjs',import.meta.url).href}`});
const running=identity=>{
  try{const text=fs.readFileSync(`/proc/${identity.pid}/stat`,'utf8');return !['Z','X'].includes(text.slice(text.lastIndexOf(')')+2).split(' ')[0])&&sameProcess(identity,processIdentity(identity.pid));}
  catch{return false;}
};
const waitFor=async predicate=>{
  const end=performance.now()+10000;
  while(performance.now()<end){if(predicate())return;await new Promise(r=>setTimeout(r,20));}
  throw Error('Owned soak fixture transition timeout');
};
for(const signal of ['SIGTERM','SIGKILL'])test(`candidate ${signal} stops its sole owned server without a check descendant`,{timeout:15000},async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-soak-lifecycle-'));
  const unrelated=spawn('/usr/bin/sleep',['60'],{stdio:'ignore'});
  const candidate=spawn(process.execPath,['scripts/candidate_live_soak.mjs','1'],{env:syntheticEnvironment(directory),stdio:['ignore','pipe','pipe']});
  let text='',serverIdentity;
  candidate.stdout.on('data',chunk=>{text=(text+chunk).slice(-20000);});candidate.stderr.resume();
  try{
    await waitFor(()=>text.includes('"round":1'));
    assert.equal(candidate.exitCode,null,`candidate must remain alive after a successful first round: ${text}`);
    // Some Linux kernels omit task/*/children. PPid in proc stat still exposes
    // the real process tree; do not replace ownership checks with fake PIDs.
    const children=fs.readdirSync('/proc').filter(name=>/^\d+$/.test(name)).filter(name=>{
      try{const stat=fs.readFileSync(`/proc/${name}/stat`,'utf8');return Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[1])===candidate.pid;}
      catch{return false;}
    }).map(Number);
    assert.equal(children.length,1,'no runner/check descendant');serverIdentity=processIdentity(children[0]);
    assert.equal(running(serverIdentity),true);
    candidate.kill(signal);
    await waitFor(()=>candidate.exitCode!==null||candidate.signalCode!==null);
    await waitFor(()=>!running(serverIdentity));
    assert.equal(unrelated.exitCode,null);assert.equal(unrelated.signalCode,null);
    if(signal==='SIGTERM'){
      const records=text.trim().split('\n').map(x=>JSON.parse(x));
      assert.equal(records.find(x=>x.candidateSummary)?.cleanupConfirmed,true);
      assert.equal(candidate.exitCode,1,'interrupted soak is not acceptance');
    }
  }finally{
    if(candidate.exitCode===null&&candidate.signalCode===null)candidate.kill('SIGTERM');
    if(serverIdentity&&running(serverIdentity))await waitFor(()=>!running(serverIdentity));
    unrelated.kill('SIGTERM');
    await Promise.all([candidate,unrelated].map(c=>c.exitCode!==null||c.signalCode!==null?Promise.resolve():new Promise(r=>c.once('exit',r))));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
test('unconfirmed candidate cleanup exits bounded, retains fixture directory and loses owned child', {timeout:10000},async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-soak-unconfirmed-'));
  const candidate=spawn(process.execPath,['--import','./tests/fixtures/soak-identity-unavailable.mjs',
    'scripts/candidate_live_soak.mjs','1'],{env:syntheticEnvironment(directory),stdio:['ignore','pipe','pipe']});
  let text='';candidate.stdout.on('data',x=>text+=x);candidate.stderr.resume();
  try{
    await waitFor(()=>candidate.exitCode!==null||candidate.signalCode!==null);
    const summary=text.trim().split('\n').map(x=>JSON.parse(x)).find(x=>x.candidateSummary);
    assert.equal(candidate.exitCode,1);assert.equal(summary.cleanupConfirmed,false);
    assert.equal(path.dirname(summary.retainedDirectory),directory);
    assert.equal(fs.existsSync(summary.retainedDirectory),true);
    await waitFor(()=>{
      try{const stat=fs.readFileSync(`/proc/${summary.ownedServerPid}/stat`,'utf8');return ['Z','X'].includes(stat.slice(stat.lastIndexOf(')')+2).split(' ')[0]);}
      catch{return true;}
    });
  }finally{
    if(candidate.exitCode===null&&candidate.signalCode===null)candidate.kill('SIGTERM');
    if(candidate.exitCode===null&&candidate.signalCode===null)await new Promise(r=>candidate.once('exit',r));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
test('backpressured unconfirmed stop preserves a public recovery record before bounded exit',{timeout:10000},async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-soak-backpressure-'));
  const candidate=spawn(process.execPath,['--import','./tests/fixtures/soak-backpressure.mjs',
    'scripts/candidate_live_soak.mjs','1'],{env:syntheticEnvironment(directory),stdio:['ignore','pipe','pipe']});
  candidate.stderr.resume();
  try{
    // Intentionally do not drain stdout until after the bounded supervisor exit.
    await waitFor(()=>candidate.exitCode!==null||candidate.signalCode!==null);
    candidate.stdout.resume();assert.equal(candidate.exitCode,1);
    const entries=fs.readdirSync(directory);assert.equal(entries.length,1);
    const record=JSON.parse(fs.readFileSync(path.join(directory,entries[0],'cleanup-recovery.json'),'utf8'));
    assert.equal(record.cleanupConfirmed,false);assert.equal(record.retainedDirectory,path.join(directory,entries[0]));
    await waitFor(()=>{
      try{const stat=fs.readFileSync(`/proc/${record.ownedServerPid}/stat`,'utf8');return ['Z','X'].includes(stat.slice(stat.lastIndexOf(')')+2).split(' ')[0]);}
      catch{return true;}
    });
  }finally{
    candidate.stdout.resume();
    if(candidate.exitCode===null&&candidate.signalCode===null)candidate.kill('SIGTERM');
    if(candidate.exitCode===null&&candidate.signalCode===null)await new Promise(r=>candidate.once('exit',r));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
