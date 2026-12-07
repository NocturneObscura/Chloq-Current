import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectMemoryCommands} from '../backend/projectMemoryCommands.js';
import {createPrivacyToken,withPrivateBoundary} from '../backend/privacyBoundary.js';

const note=()=>({approved:true,text:'Public fictional port is 4317.',source:{label:'Public brief',reference:'fixture:brief',excerpt:'Public fictional port is 4317.'}});
const base=action=>({projectId:'harbor-demo',enabled:true,
  ...(action==='list'?{}:{expectedRevision:null}),...(action==='save'?{note:note()}:{}),
  ...(action==='delete'?{noteId:'n:12345678-1234-4234-8234-123456789abc:1'}:{})});
const code=expected=>error=>error.code===expected&&error.message===expected;

test('every private or invalid command refuses before store construction',async()=>{
  let constructions=0;const execute=createProjectMemoryCommands({getStore:()=>{constructions++;throw Error('Factory must not be called');}});
  const token=createPrivacyToken();
  for(const action of ['list','save','delete','disable']) {
    for(const extra of [{privateMode:true},{privateMode:false,privacyToken:token},{privacyToken:token},{privateMode:false,privacyToken:'unknown-public-token'}])
      await assert.rejects(execute(action,{...base(action),...extra}),code('MEMORY_PRIVATE_FORBIDDEN'));
    for(const extra of [{privateMode:'false'},{privacyToken:{}},{enabled:false},{projectId:'../PUBLIC_SENTINEL'},{unexpected:'PUBLIC_SENTINEL'}])
      await assert.rejects(execute(action,{...base(action),...extra}),code('MEMORY_REQUEST_INVALID'));
    await assert.rejects(withPrivateBoundary(()=>execute(action,base(action))),code('MEMORY_PRIVATE_FORBIDDEN'));
  }
  assert.equal(constructions,0);
});

test('private markers in every accepted note/source string leaf refuse without construction or hashing',async()=>{
  let constructions=0;const execute=createProjectMemoryCommands({getStore:()=>{constructions++;throw Error('Unexpected store');}});
  for(const field of ['text','label','reference','excerpt','assertedSha256']) {
    const payload=base('save');const object=field==='text'?payload.note:payload.note.source;
    object[field]='PUBLIC\n#PRIVATE copied marker';
    await assert.rejects(execute('save',payload),code('MEMORY_PRIVATE_FORBIDDEN'));
  }
  assert.equal(constructions,0);
});

test('expired private token remains forbidden even with false flag',async()=>{
  const token=createPrivacyToken(),now=Date.now;let constructions=0;
  const execute=createProjectMemoryCommands({getStore:()=>{constructions++;}});
  try {
    Date.now=()=>now()+13*60*60*1000;
    await assert.rejects(execute('list',{...base('list'),privateMode:false,privacyToken:token}),code('MEMORY_PRIVATE_FORBIDDEN'));
  } finally {Date.now=now;}
  assert.equal(constructions,0);
});

test('normal commands dispatch only their selected operation and wait for durable completion',async()=>{
  const project={projectId:'harbor-demo',enabled:true,revision:'12345678-1234-4234-8234-123456789abc:1',notes:[]};
  const calls=[];let release;
  const store={list:async id=>{calls.push(['list',id]);return project;},
    put:async(...args)=>{calls.push(['put',...args]);await new Promise(resolve=>{release=resolve;});return project;},
    remove:async(...args)=>{calls.push(['remove',...args]);return project;},disable:async(...args)=>{calls.push(['disable',...args]);return {...project,enabled:false,revision:null};}};
  const execute=createProjectMemoryCommands({getStore:()=>store});
  const listed=await execute('list',base('list'));assert.equal(listed.ok,true);assert.deepEqual(listed.project,project);
  assert.equal(listed.selectionSizing.maxContextBytes,1024);
  let acknowledged=false;const saving=execute('save',base('save')).then(result=>{acknowledged=true;return result;});
  await Promise.resolve();assert.equal(acknowledged,false);release();
  const saved=await saving;assert.equal(saved.ok,true);assert.deepEqual(saved.project,project);
  assert.deepEqual(saved.selectionSizing,listed.selectionSizing);
  await execute('delete',base('delete'));await execute('disable',base('disable'));
  assert.deepEqual(calls.map(c=>c[0]),['list','put','remove','disable']);
  assert.equal(calls[1][1],'harbor-demo');assert.equal(calls[1][3],null);
});

test('untrusted storage failures never echo paths, contents or unknown error codes',async()=>{
  const execute=createProjectMemoryCommands({getStore:()=>{throw Object.assign(Error('PUBLIC_SECRET_PATH public note excerpt'),{code:'PUBLIC_SECRET_PATH',status:200});}});
  await assert.rejects(execute('list',base('list')),code('MEMORY_STORAGE_UNAVAILABLE'));
});

test('malformed shapes, unknown commands and oversized envelopes refuse without store access',async()=>{
  let calls=0;const execute=createProjectMemoryCommands({getStore:()=>{calls++;}});
  for(const payload of [null,[],{}, {...base('save'),note:{...note(),source:{...note().source,arbitrary:{text:'PUBLIC'}}}}])
    await assert.rejects(execute('save',payload),code('MEMORY_REQUEST_INVALID'));
  await assert.rejects(execute('unknown',base('list')),code('MEMORY_REQUEST_INVALID'));
  await assert.rejects(execute('save',{...base('save'),note:{...note(),text:'x'.repeat(9000)}}),code('MEMORY_PAYLOAD_TOO_LARGE'));
  assert.equal(calls,0);
});
