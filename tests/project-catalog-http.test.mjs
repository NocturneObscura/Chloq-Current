import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const note=()=>({text:'PUBLIC_NOTE_TEXT_MUST_NOT_ESCAPE',approved:true,source:{label:'PUBLIC_SOURCE_LABEL',excerpt:'PUBLIC_SOURCE_EXCERPT_MUST_NOT_ESCAPE'}});
function temporary(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-project-catalog-http-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
async function app(dir) {
  const child=spawn(process.execPath,['--import','./tests/fixtures/project-catalog-http-mocks.mjs','backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_ARCHITECTURE_V2:'0',
      CHLOQ_CATALOG_AUDIT_DIR:dir,CHLOQ_KEYSTORE_DIR:path.join(dir,'credentials'),CHLOQ_PROJECT_MEMORY_DIR:path.join(dir,'records')},stdio:['ignore','pipe','pipe']});
  let logs='';const collect=c=>{logs=(logs+c).slice(-65536);};child.stderr.on('data',collect);
  const endpoint=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('PUBLIC_CATALOG_STARTUP_TIMEOUT')),10000);
    child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);if(match){clearTimeout(timer);resolve('http://127.0.0.1:'+match[1]);}});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('PUBLIC_CATALOG_SERVER_EXITED'));});
  });
  const events=()=>{const file=path.join(dir,'audit.jsonl');return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  return {endpoint,events,logs:()=>logs,async stop(){
    if(child.exitCode!==null||child.signalCode!==null)return;
    child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('PUBLIC_CATALOG_CLEANUP_TIMEOUT')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});
  }};
}
const post=async(endpoint,action,payload={enabled:true,privateMode:false})=>{
  const response=await fetch(endpoint+'/api/project-memory/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
  const raw=await response.text();return {status:response.status,headers:response.headers,raw,data:JSON.parse(raw)};
};
const disk=root=>fs.existsSync(root)?fs.readdirSync(root).sort().map(name=>[name,fs.readFileSync(path.join(root,name)).toString('base64')]):null;
const noForbidden=events=>assert.deepEqual(events.filter(x=>x.type.startsWith('FORBIDDEN')),[]);
const writes=events=>events.filter(x=>x.type==='STORE_IO'&&(['writeFileSync','mkdirSync','renameSync','unlinkSync','chmodSync'].includes(x.method)
  ||x.method==='openSync'&&x.name.startsWith('.')));

test('actual cold restart discovers sorted names without remembered slug, note projection or writes',async t=>{
  const dir=temporary(t);let server=await app(dir);t.after(()=>server.stop());
  for(const projectId of ['z-public-topic','a-public-topic']) {
    const saved=await post(server.endpoint,'save',{projectId,enabled:true,expectedRevision:null,note:note()});assert.equal(saved.status,200);
  }
  await server.stop();server=await app(dir);
  const root=path.join(dir,'records'),before=disk(root),start=server.events().length;
  const response=await post(server.endpoint,'catalog');
  assert.equal(response.status,200);assert.deepEqual(response.data,{ok:true,projects:['a-public-topic','z-public-topic']});
  assert.ok(Buffer.byteLength(response.raw)<=1024);assert.equal(response.headers.get('cache-control'),'no-store');
  assert.doesNotMatch(response.raw,/PUBLIC_NOTE|PUBLIC_SOURCE|revision|storeId|records|notes|selectionSizing|credentials/);
  const events=server.events().slice(start);assert.equal(writes(events).length,0);noForbidden(events);assert.deepEqual(disk(root),before);
  // Listing IDs deliberately validates full saved records internally.
  assert.ok(events.some(x=>x.type==='STORE_IO'&&x.name==='project-a-public-topic.json'&&x.method==='openSync'));
});

test('catalog missing root remains absent; private/sticky/expired/schema refusals precede store I/O',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());const root=path.join(dir,'records');
  const empty=await post(server.endpoint,'catalog');assert.equal(empty.status,200);assert.deepEqual(empty.data,{ok:true,projects:[]});assert.equal(fs.existsSync(root),false);
  const token=JSON.parse(fs.readFileSync(path.join(dir,'synthetic-token.json'),'utf8')).token;
  for(const extra of [{privateMode:true},{privateMode:false,privacyToken:token},{privateMode:false,privacyToken:'PUBLIC_UNKNOWN_TOKEN'}]) {
    const start=server.events().length,response=await post(server.endpoint,'catalog',{enabled:true,...extra});
    assert.equal(response.status,403);assert.deepEqual(response.data,{ok:false,error:'MEMORY_PRIVATE_FORBIDDEN'});assert.deepEqual(server.events().slice(start),[]);
  }
  fs.writeFileSync(path.join(dir,'expired-clock'),'public');
  const start=server.events().length,expired=await post(server.endpoint,'catalog',{enabled:true,privateMode:false,privacyToken:token});
  assert.equal(expired.status,403);assert.deepEqual(server.events().slice(start),[]);fs.unlinkSync(path.join(dir,'expired-clock'));
  for(const extra of [{projectId:'PUBLIC_SECRET_PATH'},{path:'PUBLIC_SECRET_PATH'},{enabled:false},{expectedRevision:null},{privateMode:'false'}]) {
    const start=server.events().length,response=await post(server.endpoint,'catalog',{enabled:true,...extra});
    assert.equal(response.status,400);assert.deepEqual(response.data,{ok:false,error:'MEMORY_REQUEST_INVALID'});assert.deepEqual(server.events().slice(start),[]);
  }
  assert.equal(fs.existsSync(root),false);noForbidden(server.events());assert.doesNotMatch(server.logs(),/PUBLIC_SECRET_PATH|PUBLIC_UNKNOWN_TOKEN/);
});

test('catalog exact route inherits method, OPTIONS, access, byte and decoding controls before storage',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  const get=await fetch(server.endpoint+'/api/project-memory/catalog');assert.equal(get.status,405);assert.equal(get.headers.get('allow'),'POST');
  const options=await fetch(server.endpoint+'/api/project-memory/catalog',{method:'OPTIONS'});assert.equal(options.status,204);
  for(const suffix of ['catalog?path=PUBLIC_SECRET_PATH','catalog/extra','catalogue']) {
    const response=await fetch(server.endpoint+'/api/project-memory/'+suffix,{method:'POST',body:'{}'});assert.equal(response.status,404);assert.doesNotMatch(await response.text(),/PUBLIC_SECRET_PATH/);
  }
  const origin=await fetch(server.endpoint+'/api/project-memory/catalog',{method:'POST',headers:{Origin:'https://public-fixture.invalid'},body:'{"enabled":true}'});assert.equal(origin.status,403);
  for(const body of ['{',Buffer.from([0xff]),JSON.stringify({enabled:true,extra:'x'.repeat(9000)})]) {
    const response=await fetch(server.endpoint+'/api/project-memory/catalog',{method:'POST',headers:{'Content-Type':'application/json'},body});
    assert.equal(response.status,Buffer.byteLength(body)>8192?413:400);
  }
  assert.deepEqual(server.events(),[]);assert.equal(fs.existsSync(path.join(dir,'records')),false);
});

test('actual catalog reflects empty generations and Forget, but unrelated corruption refuses whole',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  const first=await post(server.endpoint,'save',{projectId:'empty-public',enabled:true,expectedRevision:null,note:note()});
  const empty=await post(server.endpoint,'delete',{projectId:'empty-public',enabled:true,expectedRevision:first.data.project.revision,noteId:first.data.project.notes[0].id});
  assert.deepEqual((await post(server.endpoint,'catalog')).data,{ok:true,projects:['empty-public']});
  await post(server.endpoint,'disable',{projectId:'empty-public',enabled:true,expectedRevision:empty.data.project.revision});
  assert.deepEqual((await post(server.endpoint,'catalog')).data,{ok:true,projects:[]});
  for(const projectId of ['good-public','broken-public'])await post(server.endpoint,'save',{projectId,enabled:true,expectedRevision:null,note:note()});
  const root=path.join(dir,'records');fs.writeFileSync(path.join(root,'project-broken-public.json'),'PUBLIC_RAW_CORRUPTION_MUST_NOT_ESCAPE');
  const before=disk(root),start=server.events().length,response=await post(server.endpoint,'catalog');
  assert.equal(response.status,503);assert.deepEqual(response.data,{ok:false,error:'MEMORY_STORAGE_CORRUPT'});assert.deepEqual(disk(root),before);
  assert.equal(writes(server.events().slice(start)).length,0);noForbidden(server.events());assert.doesNotMatch(server.logs(),/PUBLIC_NOTE|PUBLIC_SOURCE|PUBLIC_RAW_CORRUPTION/);
});

test('disconnect before a complete catalog body creates no storage work',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  await new Promise(resolve=>{
    const request=http.request(server.endpoint+'/api/project-memory/catalog',{method:'POST',headers:{'Content-Type':'application/json'}},()=>assert.fail('Incomplete body must not publish'));
    request.on('error',()=>resolve());request.write('{"enabled":');setTimeout(()=>request.destroy(),20);
  });
  assert.equal(fs.existsSync(path.join(dir,'records')),false);assert.deepEqual(server.events(),[]);
});
