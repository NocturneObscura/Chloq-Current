import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import http from 'node:http';

const projectId='harbor-demo';
const note=text=>({text,approved:true,source:{label:'Fictional public brief',reference:'fixture:harbor',excerpt:text}});
const base={projectId,enabled:true,privateMode:false};
async function app(temporary,{typed=false,quantity=false}={}) {
  const child=spawn(process.execPath,['backend/server.js'],{env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
    CHLOQ_ARCHITECTURE_V2:'0',CHLOQ_EXPERIMENT_TYPED_MASS_FILTER:typed?'1':'0',CHLOQ_EXPERIMENT_TYPED_QUANTITY_FILTER:quantity?'1':'0',CHLOQ_KEYSTORE_DIR:path.join(temporary,'keys'),CHLOQ_PROJECT_MEMORY_DIR:path.join(temporary,'records')},stdio:['ignore','pipe','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{
    let output='';const timer=setTimeout(()=>reject(Error('MEMORY_APP_STARTUP_TIMEOUT')),10000);
    child.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/localhost:(\d+)/);if(match){clearTimeout(timer);resolve('http://127.0.0.1:'+match[1]);}});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('MEMORY_APP_EXITED'));});
  });
  return {endpoint,async stop(){child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else child.once('exit',resolve);});}};
}
const post=async(endpoint,action,body)=>{
  const response=await fetch(endpoint+'/api/project-memory/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  return {status:response.status,headers:response.headers,body:await response.json()};
};
const temporary=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-memory-http-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};

test('POST record lifecycle persists source/revision across an actual server restart',async t=>{
  const dir=temporary(t);let server=await app(dir);t.after(()=>server.stop());
  const empty=await post(server.endpoint,'list',base);
  assert.equal(empty.status,200);assert.equal(empty.body.project.enabled,false);
  assert.equal(fs.existsSync(path.join(dir,'records')),false);
  const saved=await post(server.endpoint,'save',{...base,expectedRevision:null,note:note('Public port is 4317.')});
  assert.equal(saved.status,200);assert.equal(saved.body.ok,true);
  const first=saved.body.project;
  assert.equal(first.notes[0].policy,'local_only');assert.equal(first.notes[0].text,'Public port is 4317.');
  await server.stop();server=await app(dir);
  const restored=await post(server.endpoint,'list',base);assert.deepEqual(restored.body.project,first);
  const corrected=await post(server.endpoint,'save',{...base,expectedRevision:first.revision,note:{...note('Public port is now 5328.'),id:first.notes[0].id}});
  assert.equal(corrected.status,200);assert.notEqual(corrected.body.project.revision,first.revision);
  const stale=await post(server.endpoint,'delete',{...base,expectedRevision:first.revision,noteId:first.notes[0].id});
  assert.equal(stale.status,409);assert.equal(stale.body.error,'MEMORY_REVISION_CONFLICT');
  const deleted=await post(server.endpoint,'delete',{...base,expectedRevision:corrected.body.project.revision,noteId:first.notes[0].id});
  assert.equal(deleted.status,200);assert.equal(deleted.body.project.notes.length,0);
  const disabled=await post(server.endpoint,'disable',{...base,expectedRevision:deleted.body.project.revision});
  assert.equal(disabled.status,200);assert.equal(disabled.body.project.enabled,false);
  for(const file of fs.readdirSync(path.join(dir,'records'))) {
    const bytes=fs.readFileSync(path.join(dir,'records',file),'utf8');
    assert.equal(bytes.includes('Public port is'),false);
  }
});

test('private and malformed HTTP commands do not create a memory root or reveal content',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  for(const action of ['list','save','delete','disable']) {
    const valid={...base,...(action==='list'?{}:{expectedRevision:null}),
      ...(action==='save'?{note:note('Public fixture.')}:{}) ,
      ...(action==='delete'?{noteId:'n:12345678-1234-4234-8234-123456789abc:1'}:{})};
    for(const privacy of [{privateMode:true},{privacyToken:'unknown-public-token',privateMode:false}]) {
      const r=await post(server.endpoint,action,{...valid,...privacy});
      assert.equal(r.status,403);assert.deepEqual(r.body,{ok:false,error:'MEMORY_PRIVATE_FORBIDDEN'});
      assert.equal(r.headers.get('cache-control'),'no-store');
    }
    const bad=await post(server.endpoint,action,{...valid,interaction:{id:'PUBLIC_SECRET_PATH'}});
    assert.equal(bad.status,400);assert.equal(JSON.stringify(bad.body).includes('PUBLIC_SECRET_PATH'),false);
  }
  const marked=note('Public fixture.');marked.source.excerpt='Public\n#PRIVATE copied source marker';
  const refused=await post(server.endpoint,'save',{...base,expectedRevision:null,note:marked});
  assert.equal(refused.status,403);assert.equal(fs.existsSync(path.join(dir,'records')),false);
});

test('memory route methods, suffixes, JSON and byte limits fail before storage',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  const get=await fetch(server.endpoint+'/api/project-memory/list');assert.equal(get.status,405);assert.equal(get.headers.get('allow'),'POST');
  for(const suffix of ['list?privacyToken=PUBLIC_SECRET_PATH','unknown','save/extra']) {
    const response=await fetch(server.endpoint+'/api/project-memory/'+suffix);
    assert.equal(response.status,404);assert.equal((await response.text()).includes('PUBLIC_SECRET_PATH'),false);
  }
  const malformed=await fetch(server.endpoint+'/api/project-memory/save',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
  assert.equal(malformed.status,400);assert.deepEqual(await malformed.json(),{ok:false,error:'MEMORY_REQUEST_INVALID'});
  const oversized=await post(server.endpoint,'save',{...base,expectedRevision:null,note:note('x'.repeat(9000))});
  assert.equal(oversized.status,413);assert.equal(oversized.body.error,'MEMORY_PAYLOAD_TOO_LARGE');
  assert.equal(fs.existsSync(path.join(dir,'records')),false);
});

test('corrupt retained data yields a fixed refusal and is never silently recreated',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  await post(server.endpoint,'save',{...base,expectedRevision:null,note:note('Public fixture.')});
  const file=path.join(dir,'records','project-harbor-demo.json'),broken='PUBLIC_SECRET_PATH malformed data';
  fs.writeFileSync(file,broken);
  const response=await post(server.endpoint,'list',base);
  assert.equal(response.status,503);assert.deepEqual(response.body,{ok:false,error:'MEMORY_STORAGE_CORRUPT'});
  assert.equal(fs.readFileSync(file,'utf8'),broken);
});

test('chunk-split UTF8 survives exactly and invalid UTF8 refuses before storage',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  const text='Public 雪 port is 4317.',encoded=Buffer.from(JSON.stringify({...base,expectedRevision:null,note:note(text)}));
  const split=encoded.indexOf(Buffer.from('雪'))+1;
  const result=await new Promise((resolve,reject)=>{
    const request=http.request(server.endpoint+'/api/project-memory/save',{method:'POST',headers:{'Content-Type':'application/json'}},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
    });
    request.on('error',reject);request.write(encoded.subarray(0,split));setTimeout(()=>request.end(encoded.subarray(split)),10);
  });
  assert.equal(result.status,200);assert.equal(result.body.project.notes[0].text,text);
  assert.equal(result.body.project.notes[0].source.excerpt,text);
  const bad=Buffer.from(JSON.stringify({...base,projectId:'invalid-utf8',expectedRevision:null,note:note('Public invalid byte.')}));
  bad[bad.indexOf(Buffer.from('Public invalid byte.'))]=0xff;
  const refused=await fetch(server.endpoint+'/api/project-memory/save',{method:'POST',headers:{'Content-Type':'application/json'},body:bad});
  assert.equal(refused.status,400);assert.equal(fs.existsSync(path.join(dir,'records','project-invalid-utf8.json')),false);
});

test('opt-in mass-filter route denies private and ambiguous requests before storage',async t=>{
  const dir=temporary(t),server=await app(dir,{typed:true});t.after(()=>server.stop());
  const blank=await post(server.endpoint,'filter-mass',{});
  assert.equal(blank.status,400);assert.equal(blank.body.error,'MEMORY_REQUEST_INVALID');
  const privateResponse=await post(server.endpoint,'filter-mass',{privateMode:true});
  assert.equal(privateResponse.status,403);assert.equal(privateResponse.body.error,'MEMORY_PRIVATE_FORBIDDEN');
  const provider=await post(server.endpoint,'filter-mass',{projectMemory:{},rowNoteId:'x',ruleNoteId:'y',
    outboundPermissions:{web:false,cloud:true}});
  assert.equal(provider.status,403);assert.equal(provider.body.error,'MEMORY_OUTBOUND_FORBIDDEN');
  assert.equal(fs.existsSync(path.join(dir,'records')),false);
});

test('mass-filter route is off by default',async t=>{
  const dir=temporary(t),server=await app(dir);t.after(()=>server.stop());
  const result=await post(server.endpoint,'filter-mass',{});
  assert.equal(result.status,404);assert.equal(result.body.error,'MEMORY_ROUTE_NOT_FOUND');
});

test('typed HTTP route applies both strict limits from the current stored approvals',async t=>{
  const dir=temporary(t),server=await app(dir,{typed:true});t.after(()=>server.stop());
  const stored=async (payload,expectedRevision,id)=>{
    const result=await post(server.endpoint,'save',{...base,expectedRevision,note:{...note(JSON.stringify(payload)),...(id?{id}:{})}});
    assert.equal(result.status,200,JSON.stringify(result.body));return result.body.project;
  };
  const oldRows={kind:'mass-rows-v1',rows:[{name:'Old crate',grams:10000}]};
  const freshRows={kind:'mass-rows-v1',rows:[
    {name:'Lark',grams:8000},{name:'Kestrel',grams:10000},{name:'Swift',grams:12000}]};
  const rule={kind:'mass-rule-v1',lower:{grams:8000,inclusive:false},upper:{grams:12000,inclusive:false}};
  const first=await stored(oldRows,null),rowNoteId=first.notes[0].id;
  const second=await stored(rule,first.revision),ruleNoteId=second.notes.find(n=>n.id!==rowNoteId).id;
  const current=await stored(freshRows,second.revision,rowNoteId);
  const input={projectMemory:{enabled:true,projectId,revision:current.revision,noteIds:[rowNoteId,ruleNoteId]},
    rowNoteId,ruleNoteId,outboundPermissions:{web:false,cloud:false}};
  const result=await post(server.endpoint,'filter-mass',input);
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.deepEqual(result.body.names,['Kestrel']);
  assert.equal(result.body.llm_inference,false);
  assert.equal(result.body.project_memory.revision,current.revision);
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.equal(JSON.stringify(result.body).includes('Swift'),false);
  const stale=await post(server.endpoint,'filter-mass',{...input,projectMemory:{...input.projectMemory,revision:second.revision}});
  assert.equal(stale.status,409,JSON.stringify(stale.body));assert.equal(stale.body.error,'MEMORY_SNAPSHOT_STALE');
  assert.equal(stale.body.names,undefined);
  const deadline=Date.now()+3000;
  while(fs.existsSync(path.join(dir,'records','.recall-owner'))){
    assert.ok(Date.now()<deadline,'recall lease survived response');await new Promise(resolve=>setTimeout(resolve,10));
  }
  const inclusive=await stored({kind:'mass-rule-v1',lower:{grams:8000,inclusive:false},upper:{grams:12000,inclusive:true}},current.revision,ruleNoteId);
  const inclusiveResult=await post(server.endpoint,'filter-mass',{...input,projectMemory:{...input.projectMemory,revision:inclusive.revision}});
  assert.equal(inclusiveResult.status,200,JSON.stringify(inclusiveResult.body));
  assert.deepEqual(inclusiveResult.body.names,['Kestrel','Swift']);
});

test('quantity route is off by default and has the same pre-storage privacy rules',async t=>{
  const dir=temporary(t);
  const off=await app(dir,{typed:true});t.after(()=>off.stop());
  assert.equal((await post(off.endpoint,'filter-quantity',{})).status,404);
  const server=await app(dir,{quantity:true});t.after(()=>server.stop());
  const result=await post(server.endpoint,'filter-quantity',{privateMode:true});
  assert.deepEqual(result.body,{ok:false,error:'MEMORY_PRIVATE_FORBIDDEN'});
  assert.equal(result.status,403);
  const outbound=await post(server.endpoint,'filter-quantity',{
    projectMemory:{},rowNoteId:'x',ruleNoteId:'y',outboundPermissions:{web:true,cloud:false}});
  assert.equal(outbound.status,403);
  assert.equal(outbound.body.error,'MEMORY_OUTBOUND_FORBIDDEN');
  assert.equal(fs.existsSync(path.join(dir,'records')),false);
});

test('quantity HTTP route applies current explicit rules and refuses a conflict without leaking rows',async t=>{
  const dir=temporary(t),server=await app(dir,{quantity:true});t.after(()=>server.stop());
  const stored=async (data,expectedRevision,id)=>{
    const result=await post(server.endpoint,'save',{...base,expectedRevision,note:{...note(JSON.stringify(data)),...(id?{id}:{})}});
    assert.equal(result.status,200,JSON.stringify(result.body));return result.body.project;
  };
  const first=await stored({kind:'quantity-rows-v1',unit:'days',rows:[
    {id:'A1',value:20,tags:[]},{id:'A2',value:14,tags:['opened']},{id:'A3',value:21,tags:[]},{id:'A4',value:19,tags:[]}
  ]},null);
  const rowNoteId=first.notes[0].id;
  const upper=inclusive=>({lower:null,upper:{value:20,inclusive},excludeTags:['opened']});
  const policy=rules=>({kind:'quantity-policy-v1',unit:'days',rules});
  const original=await stored(policy([upper(false)]),first.revision);
  const ruleNoteId=original.notes.find(n=>n.id!==rowNoteId).id;
  const input=revision=>({projectMemory:{enabled:true,projectId,revision,noteIds:[rowNoteId,ruleNoteId]},
    rowNoteId,ruleNoteId,outboundPermissions:{web:false,cloud:false}});
  const run=rev=>post(server.endpoint,'filter-quantity',input(rev));
  const before=await run(original.revision);
  assert.equal(before.status,200,JSON.stringify(before.body));
  assert.deepEqual(before.body.ids,['A4']);
  assert.equal(before.body.llm_inference,false);
  assert.equal(before.headers.get('cache-control'),'no-store');
  assert.equal(before.body.project_memory.revision,original.revision);
  const current=await stored(policy([upper(true)]),original.revision,ruleNoteId);
  const stale=await run(original.revision);
  assert.equal(stale.status,409);assert.deepEqual(stale.body,{ok:false,error:'MEMORY_SNAPSHOT_STALE'});
  const after=await run(current.revision);
  assert.equal(after.status,200,JSON.stringify(after.body));
  assert.deepEqual(after.body.ids,['A1','A4']);
  const conflict=await stored(policy([upper(true),upper(false)]),current.revision,ruleNoteId);
  const refused=await run(conflict.revision);
  assert.equal(refused.status,400);assert.deepEqual(refused.body,{ok:false,error:'TYPED_RULE_CONFLICT'});
});
