// Public CLI fault fixtures. They intercept Docker in a private PATH; no actual daemon or resource enforcement is claimed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';

const runner=fileURLToPath(new URL('../scripts/run_constraint_profile.mjs',import.meta.url));
const shim=String.raw`
const fs=require('node:fs'),path=require('node:path');
const f=process.env.CONSTRAINT_REVIEW_STATE,mode=process.env.CONSTRAINT_REVIEW_FAULT;
const a=process.argv.slice(2).filter(x=>!x.startsWith('--host='));
let s=fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):{};
const save=()=>fs.writeFileSync(f,JSON.stringify(s));
function inspection(){return [{Id:s.id,Image:'sha256:'+'a'.repeat(64),
 Config:{Labels:{'org.chloq.constraint-owner':s.nonce}},
 HostConfig:{Memory:4294967296,MemorySwap:4294967296,NanoCpus:2000000000,PidsLimit:128,
 NetworkMode:'none',ReadonlyRootfs:true,Privileged:false,CapDrop:['ALL'],SecurityOpt:['no-new-privileges']},
 State:{Running:s.running,ExitCode:s.running?null:0,Status:s.running?'running':'exited'}}];}
if(a[0]==='version')console.log(JSON.stringify({Version:'review-stub',ApiVersion:'review-stub'}));
else if(a[0]==='image')console.log(JSON.stringify('sha256:'+'a'.repeat(64)));
else if(a[0]==='create'){
 s={id:'b'.repeat(64),nonce:a.find(x=>x.startsWith('--label=')).split('=').at(-1),
 cid:a.find(x=>x.startsWith('--cidfile=')).slice(10),inspects:0,removed:false,running:false,calls:['create']};
 fs.writeFileSync(s.cid,s.id);save();console.log(s.id);
}else if(a[0]==='inspect'){
 s.inspects++;s.calls.push('inspect');save();
 if(s.inspects===3&&mode==='writefail'){
   const dir=path.dirname(s.cid);
   fs.writeFileSync(path.join(dir,'software-before-removal.json'),'review injected existing-file failure');
   fs.writeFileSync(path.join(dir,'software-result.json'),'review injected existing-file failure');
 }
 if(s.inspects===3&&mode==='cleanup-signal'){
   process.kill(process.ppid,'SIGTERM');
   setTimeout(()=>console.log(JSON.stringify(inspection())),50);
 }else console.log(JSON.stringify(inspection()));
}else if(a[0]==='start'){
 s.calls.push('start');s.running=mode==='cleanup-signal';save();
 console.log('CHLOQ_CONSTRAINT_RECEIPT '+JSON.stringify({ok:true}));
}else if(a[0]==='kill'){s.calls.push('kill');s.running=false;save();}
else if(a[0]==='rm'){s.calls.push('rm');s.removed=true;save();console.log(s.id);}
else if(a[0]==='container'){s.calls.push('ls');save();}
else {console.error('unexpected fake Docker arguments');process.exitCode=2;}
`;
function run(fault, uid=1000){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-final-review-'));
 const docker=path.join(temp,'docker'),state=path.join(temp,'state.json');
 fs.writeFileSync(docker,'#!'+process.execPath+'\n'+shim,{mode:0o700});
 // Downstream tests use a fake Docker executable. Model the qualifying host
 // UID only inside that fixture child; never alter the real CLI requirement.
 const identityFixture='data:text/javascript,'+encodeURIComponent('process.getuid=()=>'+uid);
 const result=spawnSync(process.execPath,['--import',identityFixture,runner],{
  env:{...process.env,PATH:temp+':'+process.env.PATH,CONSTRAINT_REVIEW_STATE:state,CONSTRAINT_REVIEW_FAULT:fault},
  encoding:'utf8',timeout:15000,maxBuffer:65536});
 assert.equal(result.error,undefined,'bounded diagnostic process completed');
 const artifact=result.stdout.match(/Constraint evidence: (.+)/)?.[1];
 assert.ok(artifact,result.stdout+'\n'+result.stderr);
 const receipt=JSON.parse(fs.readFileSync(path.join(artifact,'receipt.json'),'utf8'));
 const dockerState=fs.existsSync(state)?JSON.parse(fs.readFileSync(state,'utf8')):null;

 return {result,receipt,dockerState};
}
test('a nonqualifying diagnostic UID refuses before consulting Docker',()=>{
 const {result,receipt,dockerState}=run('writefail',1001);
 assert.equal(result.status,1);
 assert.equal(receipt.error,'CONSTRAINT_REQUIRES_LINUX_UID1000');
 assert.equal(receipt.runs.length,0);
 assert.equal(dockerState,null);
});
test('receipt retains exact owned run after lifecycle evidence/result writes fail',()=>{
 const {result,receipt,dockerState}=run('writefail');
 assert.equal(result.status,1);
 assert.equal(dockerState.running,false,'failure retains at most a stopped container');
 assert.equal(receipt.runs.length,1,'top-level receipt must retain failed owned run');
 assert.equal(receipt.runs[0].id,dockerState.id);
 assert.equal(receipt.runs[0].cleanup.confirmed,false);
});
test('signal during cleanup cannot interrupt exact owned stop/removal',()=>{
 const {result,receipt,dockerState}=run('cleanup-signal');
 assert.equal(result.status,1);
 assert.equal(dockerState.running,false,'cleanup stopped the owned workload');
 assert.equal(dockerState.removed,true,'cleanup removed exact owned container');
 assert.equal(receipt.runs[0].cleanup.confirmed,true);
});
test('receipt identifies the actual uncommitted supervisor bytes separately from source commit',()=>{
 const {receipt}=run('writefail');
 assert.equal(receipt.supervisor?.file,'scripts/run_constraint_profile.mjs');
 assert.equal(receipt.supervisor?.sha256,crypto.createHash('sha256').update(fs.readFileSync(runner)).digest('hex'));
 assert.equal(typeof receipt.workingTreeDirty,'boolean');
});
