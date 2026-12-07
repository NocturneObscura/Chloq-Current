import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectMemoryCommands} from '../backend/projectMemoryCommands.js';
import {createPrivacyToken,withPrivateBoundary} from '../backend/privacyBoundary.js';
import {MemoryStoreError} from '../backend/projectMemoryStore.js';

const code=value=>error=>error.code===value&&error.message===value;
test('catalog dispatch returns only complete IDs and skips project selection sizing',async()=>{
  const ids=Array.from({length:16},(_,i)=>'p'+String(i).padStart(2,'0')+'x'.repeat(45));let calls=0;
  const execute=createProjectMemoryCommands({getStore:()=>({listProjects:async()=>{calls++;return ids;},disable:()=>assert.fail('catalog is not disable')})});
  const response=await execute('catalog',{enabled:true,privateMode:false});
  assert.deepEqual(response,{ok:true,projects:ids});assert.ok(Buffer.byteLength(JSON.stringify(response))<=1024);assert.equal(calls,1);
});
test('catalog private, sticky, unknown and invalid shapes refuse before lazy store construction',async()=>{
  let calls=0;const execute=createProjectMemoryCommands({getStore:()=>{calls++;throw Error('PUBLIC factory must not run');}}),token=createPrivacyToken();
  for(const extra of [{privateMode:true},{privateMode:false,privacyToken:token},{privacyToken:token},{privateMode:false,privacyToken:'PUBLIC_UNKNOWN_TOKEN'}])
    await assert.rejects(execute('catalog',{enabled:true,...extra}),code('MEMORY_PRIVATE_FORBIDDEN'));
  await assert.rejects(withPrivateBoundary(()=>execute('catalog',{enabled:true,privateMode:false})),code('MEMORY_PRIVATE_FORBIDDEN'));
  for(const payload of [null,[],{}, {enabled:false},{enabled:'true'},{enabled:true,privateMode:'false'},{enabled:true,privacyToken:{}},
    {enabled:true,projectId:'public-project'},{enabled:true,path:'PUBLIC_SECRET_PATH'},{enabled:true,expectedRevision:null},
    {enabled:true,projects:[]},{enabled:true,note:{text:'PUBLIC'}}])
    await assert.rejects(execute('catalog',payload),code('MEMORY_REQUEST_INVALID'));
  assert.equal(calls,0);
});
test('catalog expired token cannot be downgraded with a false private flag',async()=>{
  const token=createPrivacyToken(),now=Date.now;let calls=0;const execute=createProjectMemoryCommands({getStore:()=>{calls++;}});
  try {Date.now=()=>now()+13*60*60*1000;await assert.rejects(execute('catalog',{enabled:true,privateMode:false,privacyToken:token}),code('MEMORY_PRIVATE_FORBIDDEN'));}
  finally {Date.now=now;}
  assert.equal(calls,0);
});
test('catalog complete serialized response over1024 bytes refuses with a fixed error',async()=>{
  const execute=createProjectMemoryCommands({getStore:()=>({listProjects:async()=>['PUBLIC_SECRET_PATH'.repeat(80)]})});
  await assert.rejects(execute('catalog',{enabled:true}),code('MEMORY_STORAGE_UNAVAILABLE'));
});
test('catalog storage failures stay fixed and preserve ordinary busy/corrupt/unsafe errors',async()=>{
  for(const error of [Error('PUBLIC_SECRET_PATH source text'),new MemoryStoreError('MEMORY_STORE_BUSY'),new MemoryStoreError('MEMORY_STORAGE_CORRUPT'),new MemoryStoreError('MEMORY_STORAGE_UNSAFE')]) {
    const execute=createProjectMemoryCommands({getStore:()=>({listProjects:async()=>{throw error;}})});
    await assert.rejects(execute('catalog',{enabled:true}),code(error instanceof MemoryStoreError?error.code:'MEMORY_STORAGE_UNAVAILABLE'));
  }
});
