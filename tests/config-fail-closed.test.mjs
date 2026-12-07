import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadConfig} from '../backend/config.js';
import {searchWeb} from '../backend/webSearch.js';
import {requestGeminiJson} from '../backend/geminiProvider.js';
import {generateNvidiaChat} from '../backend/nvidiaProvider.js';

test('invalid configuration denies search and both providers before transport, including reload',async()=>{
 const read=fs.readFileSync,fetch=globalThis.fetch;let transport=0;
 globalThis.fetch=async()=>{transport++;throw Error('forbidden transport');};
 try{
  for(const bad of ['{bad','null','[]','{}','{"webSearch":{"enabled":"false"}}','{"webSearch":{"enabled":true},"outbound":{"cloud":"false"}}',null]){
   fs.readFileSync=function(file,...args){if(String(file).endsWith('/backend/config.json')){if(bad===null)throw Object.assign(Error('synthetic unreadable'),{code:'EACCES'});return bad;}return read.call(this,file,...args);};
   const config=loadConfig();
   assert.equal(config.webSearch?.enabled,false);
   assert.equal(config.outbound?.cloud,false);
   await assert.rejects(searchWeb('public fixture'),{code:'OUTBOUND_CONFIG_UNAVAILABLE'});
   await assert.rejects(requestGeminiJson({model:'fixture',apiKey:'public-fake',contents:[],fetchImpl:globalThis.fetch}),{code:'OUTBOUND_CONFIG_UNAVAILABLE'});
   await assert.rejects(generateNvidiaChat({apiKey:'public-fake',messages:[{role:'user',content:'public'}],fetchImpl:globalThis.fetch}),{code:'OUTBOUND_CONFIG_UNAVAILABLE'});
  }
  assert.equal(transport,0);
 }finally{fs.readFileSync=read;globalThis.fetch=fetch;loadConfig();}
});
test('valid disabled search and cloud settings remain distinct and repair reload restores configuration',()=>{
 const read=fs.readFileSync;
 try{
  fs.readFileSync=function(file,...args){if(String(file).endsWith('/backend/config.json'))return '{"webSearch":{"enabled":false},"outbound":{"cloud":true}}';return read.call(this,file,...args);};
  const config=loadConfig();assert.equal(config.webSearch.enabled,false);assert.equal(config.outbound.cloud,true);
 }finally{fs.readFileSync=read;}
 assert.equal(loadConfig().webSearch.enabled,true);
});
test('reload denial between HTML and API prevents the second search transport',async()=>{
 const read=fs.readFileSync,fetch=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>{
   calls++;fs.readFileSync=function(file,...args){if(String(file).endsWith('/backend/config.json'))return '{bad';return read.call(this,file,...args);};
   loadConfig();return new Response('');
  };
  await assert.rejects(searchWeb('public fixture'),{code:'OUTBOUND_CONFIG_UNAVAILABLE'});
  assert.equal(calls,1);
 }finally{fs.readFileSync=read;globalThis.fetch=fetch;loadConfig();}
});
test('valid search-disabled/cloud-enabled policy permits cloud transport and denies search',async()=>{
 const read=fs.readFileSync;let calls=0;
 try{
  fs.readFileSync=function(file,...args){if(String(file).endsWith('/backend/config.json'))return '{"webSearch":{"enabled":false},"outbound":{"cloud":true}}';return read.call(this,file,...args);};loadConfig();
  await assert.rejects(searchWeb('public'),{code:'OUTBOUND_CONFIG_DENIED'});
  const result=await requestGeminiJson({model:'public',apiKey:'public',contents:[],fetchImpl:async()=>{calls++;return new Response('{}');}});
  assert.equal(result.ok,true);assert.equal(calls,1);
 }finally{fs.readFileSync=read;loadConfig();}
});
