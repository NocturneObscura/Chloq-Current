import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('active study safety monitoring survives early caller cancellation until real cleanup',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-study-cancel-'));
  try {
    const script=`import assert from 'node:assert/strict';
      const timers=new Map(),set=globalThis.setInterval,clear=globalThis.clearInterval;
      globalThis.setInterval=(fn,ms,...args)=>{const id=set(fn,ms,...args);timers.set(id,ms);return id;};
      globalThis.clearInterval=id=>{timers.delete(id);return clear(id);};
      process.kill=pid=>{assert.equal(pid,99999999);throw Object.assign(new Error('fixture process gone'),{code:'ESRCH'});};
      const originalFetch=globalThis.fetch;let started,rejectResponse;
      const began=new Promise(r=>started=r);
      globalThis.fetch=(url,options)=>String(url).endsWith('/v1/chat/completions')
        ? new Promise((resolve,reject)=>{rejectResponse=reject;started();}) : originalFetch(url,options);
      const {generateLocalChat,shutdownLocalRuntime}=await import('./backend/localRuntime.js');
      const {capacityLedger}=await import('./backend/capacityLedger.js');
      const controller=new AbortController();
      const request=generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed synthetic cancel'}],
        reasoningMode:'on',returnMetadata:true,maxTokens:64,signal:controller.signal});
      await began;assert.equal(capacityLedger.reservedRamMb,600);
      const rejected=assert.rejects(request,/synthetic cancel/);controller.abort(new Error('synthetic cancel'));
      await rejected;
      assert.ok([...timers.values()].includes(500),'active study monitor must survive caller detachment');
      assert.equal(capacityLedger.reservedRamMb,600,'reservation retained until real cleanup');
      rejectResponse(new Error('synthetic cancel'));
      await new Promise(r=>setTimeout(r,100));
      assert.equal(capacityLedger.reservedRamMb,0);assert.equal(timers.size,0);
      rejectResponse=null;
      const active=generateLocalChat({tier:'3B',messages:[{role:'user',content:'fixed synthetic shutdown'}],
        reasoningMode:'on',returnMetadata:true,maxTokens:64});
      while(!rejectResponse)await new Promise(r=>setTimeout(r,10));
      const rejectedActive=assert.rejects(active,/shutting down/);
      const shutdown=shutdownLocalRuntime();await rejectedActive;
      assert.equal(capacityLedger.reservedRamMb,600,'shutdown also retains reservation until actual cleanup');
      rejectResponse(new Error('Local runtime shutting down'));
      assert.equal((await shutdown).status,'stopped');
      assert.equal(capacityLedger.reservedRamMb,0);assert.equal(timers.size,0);
      console.log('CANCELLATION_CLEANUP_OK');process.exit(0);`;
    const result=spawnSync(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','--input-type=module','-e',script],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,
      env:{...process.env,CHLOQ_PRIVATE_FIXTURE:'1',CHLOQ_REASONING_STUDY:'1',CHLOQ_STUDY_CONTEXT:'1024',
        CHLOQ_LOW_MEMORY_PROFILE:'0',CHLOQ_EXPERIMENTAL_LOW_CPU:'0',CHLOQ_EXPERIMENTAL_K_CACHE:'f16',CHLOQ_KEYSTORE_DIR:directory}});
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/CANCELLATION_CLEANUP_OK/);
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
