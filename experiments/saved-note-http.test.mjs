import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const project = {enabled:true, projectId:'indigo'};
const route = 'filter-mass';
const rowData = {kind:'mass-rows-v1',rows:[
  {name:'Lark',grams:8000},{name:'Fern',grams:10000},{name:'Gull',grams:12000}
]};
const range = (lower,upper)=>({kind:'mass-rule-v1',lower:{grams:lower,inclusive:false},upper:{grams:upper,inclusive:false}});

async function app(t, enabled) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(),'chloq-mass-http-'));
  const records=path.join(profile,'records'), outbound=path.join(profile,'outbound-attempt');
  const preload=path.join(profile,'preload.mjs');
  await fs.writeFile(preload,
    "import {appendFileSync} from 'node:fs';\n"+
    "globalThis.fetch=async()=>{appendFileSync("+JSON.stringify(outbound)+",'attempt');throw Error('PREVIEW_OUTBOUND_FORBIDDEN');};\n");
  const child=spawn(process.execPath,['--import','./tests/fixtures/preview-no-native.mjs','--import',preload,'backend/server.js'],{
    env:{...process.env, CHLOQ_HOST:'127.0.0.1', CHLOQ_PORT:'0', CHLOQ_ARCHITECTURE_V2:'0',
      CHLOQ_EXPERIMENT_SAVED_MASS:enabled?'1':'0', CHLOQ_PROJECT_MEMORY_DIR:records, CHLOQ_KEYSTORE_DIR:path.join(profile,'keys')},
    stdio:['ignore','pipe','pipe']});
  const closed=once(child,'close');
  let stderr='';
  child.stderr.setEncoding('utf8').on('data',chunk=>{stderr+=chunk;});
  t.after(async()=>{
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
    await closed;
    assert.doesNotMatch(stderr,/PREVIEW_OUTBOUND_FORBIDDEN|PREVIEW_NATIVE_SUBPROCESS_FORBIDDEN/);
    try {await assert.rejects(fs.stat(outbound),{code:'ENOENT'});}
    finally {await fs.rm(profile,{recursive:true,force:true});}
  });
  let stdout='';
  const endpoint=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Fixture startup timed out')),10000);
    closed.then(()=>{clearTimeout(timer);reject(Error('Fixture exited before startup'));},reject);
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      stdout+=chunk;const match=stdout.match(/localhost:(\d+)/);
      if(match){clearTimeout(timer);resolve('http://127.0.0.1:'+match[1]);}
    });
  });
  return {records, async post(action,body,headers={}){
    const r=await fetch(endpoint+'/api/project-memory/'+action,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    return {status:r.status,body:await r.json(),cache:r.headers.get('cache-control')};
  }};
}

async function save(server, revision, value, id) {
  const text=typeof value==='string'?value:JSON.stringify(value);
  const r=await server.post('save',{...project,expectedRevision:revision,note:{...(id?{id}:{}),text,approved:true,source:{label:'Synthetic fixture',excerpt:text}}});
  assert.equal(r.status,200,JSON.stringify(r.body));
  return r.body.project;
}
const refused=(status,error)=>({status,body:{ok:false,error},cache:'no-store'});
test('typed saved rule is disabled by default and does not open storage',async t=>{
  const s=await app(t,false);
  assert.deepEqual(await s.post(route,{}),refused(404,'MEMORY_ROUTE_NOT_FOUND'));
  await assert.rejects(fs.stat(s.records),{code:'ENOENT'});
});
test('explicit approved pair evaluates exactly on the real local app and disk without outbound',async t=>{
  const s=await app(t,true);
  assert.deepEqual(await s.post(route,{privateMode:true}),refused(403,'MEMORY_PRIVATE_FORBIDDEN'));
  assert.deepEqual(await s.post(route,{privateMode:false,privacyToken:'unknown'}),refused(403,'MEMORY_PRIVATE_FORBIDDEN'));
  assert.deepEqual(await s.post(route,{}),refused(400,'MEMORY_REQUEST_INVALID'));
  await assert.rejects(fs.stat(s.records),{code:'ENOENT'});
  const initial=await save(s,null,rowData), rowNoteId=initial.notes[0].id;
  let final=await save(s,initial.revision,range(8000,12000)), ruleNoteId=final.notes.find(n=>n.id!==rowNoteId).id;
  const payload=()=>({selection:{...project,noteIds:[rowNoteId,ruleNoteId],revision:final.revision},rowNoteId,ruleNoteId});
  const leaseReleased=async()=>{
    const marker=path.join(s.records,'.recall-owner'), deadline=Date.now()+3000;
    for(;;){
      try {await fs.stat(marker);}
      catch(error){if(error.code==='ENOENT')return;throw error;}
      assert.ok(Date.now()<deadline,'Owned recall lease outlived the request');
      await new Promise(resolve=>setTimeout(resolve,10));
    }
  };
  const first=payload(), good=await s.post(route,first);
  assert.deepEqual(good,{status:200,body:{ok:true,revision:final.revision,names:['Fern']},cache:'no-store'});
  await leaseReleased();
  assert.equal((await s.post(route,first,{Origin:'https://untrusted.invalid'})).status,403);
  assert.deepEqual(await s.post(route,{...first,ruleNoteId:rowNoteId}),refused(400,'MEMORY_SELECTION_INVALID'));
  assert.deepEqual(await s.post(route,{...first,cloud:true}),refused(400,'MEMORY_REQUEST_INVALID'));
  // The source/rule are from the current revision only.
  final=await save(s,final.revision,range(10000,12000),ruleNoteId);
  assert.deepEqual(await s.post(route,first),refused(409,'MEMORY_SNAPSHOT_STALE'));
  assert.deepEqual(await s.post(route,payload()),{status:200,body:{ok:true,revision:final.revision,names:[]},cache:'no-store'});
  final=await save(s,final.revision,'Use exactly 8 to 12 kg, or guess if unclear.',ruleNoteId);
  assert.deepEqual(await s.post(route,payload()),refused(422,'INVALID_TYPED_INPUT'));
  await leaseReleased();
});
