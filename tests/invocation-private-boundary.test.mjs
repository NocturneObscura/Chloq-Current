import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateOllamaText} from '../backend/ollamaProvider.js';
import {withPrivateBoundary} from '../backend/privacyBoundary.js';

test('Ollama cannot bypass private scope through injected transport',async()=>{
  let calls=0;
  await assert.rejects(withPrivateBoundary(()=>generateOllamaText({endpoint:'http://127.0.0.1:11434',
    model:'synthetic',prompt:'PUBLIC_PRIVATE_SCOPE_FIXTURE',fetchImpl:async()=>{
      calls++;return new Response(JSON.stringify({done:true,done_reason:'stop',response:'synthetic'}));
    }})),/private mode/);
  assert.equal(calls,0);
});
for(const failure of ['unowned','logging','endpoint'])test(`native private scope enforces ${failure} without caller privacy flag`,()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-invocation-private-'));
  const script=`import assert from 'node:assert/strict';import fs from 'node:fs';
    import {generateLocalChat} from './backend/localRuntime.js';
    import {withPrivateBoundary} from './backend/privacyBoundary.js';
    const read=fs.readFileSync;
    fs.readFileSync=function(file,...args){
      const p=String(file),value=()=>read.call(this,file,...args);
      if(${JSON.stringify(failure)}==='unowned'&&p.endsWith('/logs/llama-server.pid'))throw Error('synthetic missing owner');
      if(${JSON.stringify(failure)}==='logging'&&p==='/proc/99999999/cmdline')return value().replace('--log-disable','--log-enable');
      if(${JSON.stringify(failure)}==='endpoint'&&p.endsWith('/backend/models.json')){
        const registry=JSON.parse(value());registry.runtime.endpoint='http://127.0.0.1:9090';return JSON.stringify(registry);
      }return value();
    };
    await assert.rejects(withPrivateBoundary(()=>generateLocalChat({tier:'3B',
      messages:[{role:'user',content:'PUBLIC_SCOPE_OMISSION'}],requirePrivateRuntime:false})),
      new RegExp(${JSON.stringify(failure==='unowned'?'verified CHLOQ-owned runtime':failure==='logging'?'RUNTIME_ACCESS_UNAVAILABLE':'NATIVE_RUNTIME_ENDPOINT_UNSUPPORTED')}));
    console.log('PRIVATE_SCOPE_REJECTED');`;
  try{
    const result=spawnSync(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','--input-type=module','-e',script],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,
      env:{...process.env,CHLOQ_KEYSTORE_DIR:directory}});
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/PRIVATE_SCOPE_REJECTED/);
    const audit=path.join(directory,'request-audit.jsonl');
    if(fs.existsSync(audit))assert.ok(!fs.readFileSync(audit,'utf8').match(/\/(?:v1\/chat\/completions|apply-template|tokenize)/));
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
