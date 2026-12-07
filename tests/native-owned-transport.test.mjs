import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
function run(body){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-owned-transport-'));
 try{return spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',`
  import assert from 'node:assert/strict';import fs from 'node:fs';
  import {invokeModel} from './backend/modelInvocation.js';
  import {capacityLedger} from './backend/capacityLedger.js';
  const base=globalThis.fetch;let contentRequests=0;const routes=[];
  const options={provider:'local',purpose:'planner',tier:'3B',messages:[{role:'user',content:'PUBLIC authenticated transport'}]};
  ${body}
 `],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_KEYSTORE_DIR:directory},encoding:'utf8',timeout:10000});}
 finally{fs.rmSync(directory,{recursive:true,force:true});}
}
test('owned native inventory, all context probes and inference carry authorization',()=>{
 const result=run(`globalThis.fetch=async(url,args)=>{
  if(!String(url).endsWith('/health')){
   assert.equal(args.redirect,'error','native authorization and prompts must never follow redirects');assert.match(args.headers.Authorization,/^Bearer [a-f0-9]{64}$/);routes.push(new URL(url).pathname);
  }
  return base(url,args);
 };
 assert.equal(await invokeModel(options),'SYNTHETIC_PUBLIC_OUTPUT');
 for(const route of ['/v1/models','/apply-template','/tokenize','/props','/v1/chat/completions'])assert.ok(routes.includes(route),route);
 assert.equal(capacityLedger.reservedRamMb,0);`);
 assert.equal(result.status,0,result.stderr);
});
test('a responsive unowned listener never receives prompt or tokenization content',()=>{
 const result=run(`const read=fs.readFileSync;fs.readFileSync=function(file,...args){if(String(file).endsWith('/logs/llama-server.pid'))throw Error('PUBLIC missing owner');return read.call(this,file,...args);};
 globalThis.fetch=async(url,args)=>{if(!String(url).endsWith('/health'))contentRequests++;return base(url,args);};
 await assert.rejects(invokeModel(options),/owned runtime|RUNTIME_ACCESS_UNAVAILABLE/i);
 assert.equal(contentRequests,0);assert.equal(capacityLedger.reservedRamMb,0);`);
 assert.equal(result.status,0,result.stderr);
});
test('ownership loss after context probes refuses before inference without a phantom reservation',()=>{
 const result=run(`globalThis.fetch=async(url,args)=>{
  const response=await base(url,args);
  if(String(url).endsWith('/props')){
   const read=fs.readFileSync;fs.readFileSync=function(file,...args){if(String(file).endsWith('/logs/llama-server.pid'))throw Error('PUBLIC owner lost');return read.call(this,file,...args);};
  }
  if(String(url).endsWith('/v1/chat/completions'))contentRequests++;
  return response;
 };
 await assert.rejects(invokeModel(options),/owned runtime|RUNTIME_ACCESS_UNAVAILABLE/i);
 assert.equal(contentRequests,0);assert.equal(capacityLedger.reservedRamMb,0);`);
 assert.equal(result.status,0,result.stderr);
});
test('an unowned loading listener is refused even when health returns 503',()=>{
 const result=run(`const read=fs.readFileSync;fs.readFileSync=function(file,...args){if(String(file).endsWith('/logs/llama-server.pid'))throw Error('PUBLIC missing owner');return read.call(this,file,...args);};
 globalThis.fetch=async(url,args)=>{if(String(url).endsWith('/health'))return new Response('{}',{status:503});contentRequests++;return base(url,args);};
 await assert.rejects(invokeModel(options),/owned runtime/i);assert.equal(contentRequests,0);assert.equal(capacityLedger.reservedRamMb,0);`);
 assert.equal(result.status,0,result.stderr);
});
test('ordinary native configuration cannot redirect bearer credentials to a remote endpoint',()=>{
 const result=run(`const read=fs.readFileSync;fs.readFileSync=function(file,...args){const value=read.call(this,file,...args);if(String(file).endsWith('/backend/models.json')){const registry=JSON.parse(value);registry.runtime.endpoint='https://public-fixture.invalid';return JSON.stringify(registry);}return value;};
 globalThis.fetch=async()=>{contentRequests++;throw Error('PUBLIC unexpected transport');};
 await assert.rejects(invokeModel(options),/NATIVE_RUNTIME_ENDPOINT_UNSUPPORTED/);assert.equal(contentRequests,0);`);
 assert.equal(result.status,0,result.stderr);
});
test('registry changes after admission cannot redirect native authorization or prompts',()=>{
 const result=run(`let changed=false;const read=fs.readFileSync;fs.readFileSync=function(file,...args){const value=read.call(this,file,...args);if(changed&&String(file).endsWith('/backend/models.json')){const registry=JSON.parse(value);registry.runtime.endpoint='https://public-fixture.invalid';return JSON.stringify(registry);}return value;};
 globalThis.fetch=async(url,args)=>{assert.equal(new URL(url).origin,'http://127.0.0.1:8080');const response=await base(url,args);if(String(url).endsWith('/health'))changed=true;return response;};
 assert.equal(await invokeModel(options),'SYNTHETIC_PUBLIC_OUTPUT');assert.equal(capacityLedger.reservedRamMb,0);`);
 assert.equal(result.status,0,result.stderr);
});
