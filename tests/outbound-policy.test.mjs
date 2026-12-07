import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {resolveOutboundPermissions,withOutboundPermissions,assertOutboundAllowed} from '../backend/outboundPolicy.js';
import {searchWeb} from '../backend/webSearch.js';
import {requestGeminiJson} from '../backend/geminiProvider.js';
import {generateNvidiaChat} from '../backend/nvidiaProvider.js';

test('nested, asynchronous and concurrent scopes cannot widen or leak rights',async()=>{
 const no=resolveOutboundPermissions({outboundPermissions:{web:false,cloud:false}});
 await Promise.all([
  withOutboundPermissions(no,async()=>{
   await new Promise(r=>setTimeout(r,10));
   withOutboundPermissions({web:true,cloud:true},()=>{assert.throws(()=>assertOutboundAllowed('web'),{code:'OUTBOUND_WEB_DENIED'});assert.throws(()=>assertOutboundAllowed('cloud'),{code:'OUTBOUND_CLOUD_DENIED'});});
  }),
  withOutboundPermissions({web:true,cloud:true},async()=>{await Promise.resolve();assert.doesNotThrow(()=>assertOutboundAllowed('web'));assert.doesNotThrow(()=>assertOutboundAllowed('cloud'));})
 ]);
 assert.doesNotThrow(()=>assertOutboundAllowed('cloud'));
});
test('scope veto precedes search, injected providers and native HTTPS',async()=>{
 const original=https.request;let calls=0;
 const fetchImpl=async()=>{calls++;throw Error('forbidden');};
 https.request=()=>{calls++;throw Error('forbidden native transport');};
 try{
  await withOutboundPermissions({web:false,cloud:false},async()=>{
   await assert.rejects(searchWeb('public'),{code:'OUTBOUND_WEB_DENIED'});
   await assert.rejects(requestGeminiJson({model:'public',contents:[],apiKey:'public',fetchImpl}),{code:'OUTBOUND_CLOUD_DENIED'});
   for(const transport of [fetchImpl,null])await assert.rejects(generateNvidiaChat({apiKey:'public',messages:[{role:'user',content:'public'}],fetchImpl:transport}),{code:'OUTBOUND_CLOUD_DENIED'});
  });
  assert.equal(calls,0);
 }finally{https.request=original;}
});
test('permission objects are validated and copied independently of caller mutation',()=>{
 for(const outboundPermissions of [null,[],{web:'false'},{network:true}])assert.throws(()=>resolveOutboundPermissions({outboundPermissions}),{code:'INVALID_OUTBOUND_PERMISSIONS'});
 const original={web:false,cloud:true},resolved=resolveOutboundPermissions({outboundPermissions:original});original.web=true;
 assert.equal(resolved.web,false);assert.ok(Object.isFrozen(resolved));
 assert.deepEqual(resolveOutboundPermissions({prompt:'Do not browse. Explain public vocabulary.'}),{web:false,cloud:true});
 assert.deepEqual(resolveOutboundPermissions({prompt:'Local only. Explain public vocabulary.'}),{web:false,cloud:false});
});
test('an unused benign prompt alias cannot shadow prohibitions in the executed description',()=>{
 assert.equal(resolveOutboundPermissions({prompt:'PUBLIC',description:'Do not use cloud. PUBLIC task'}).cloud,false);
 assert.equal(resolveOutboundPermissions({prompt:'PUBLIC',description:'Do not browse. PUBLIC task'}).web,false);
});
