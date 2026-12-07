import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('study adapter carries sampler/template options and releases ledger without leaking traces',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-study-fixture-'));
  try {
    const script=`import assert from 'node:assert/strict';
      import {generateLocalChat} from './backend/localRuntime.js';
      import {capacityLedger} from './backend/capacityLedger.js';
      import {withPrivateBoundary,installPrivateFetchGuard} from './backend/privacyBoundary.js';
      installPrivateFetchGuard();
      for(const reasoningMode of ['on','off']){
        const r=await withPrivateBoundary(()=>generateLocalChat({tier:'3B',messages:[{role:'user',content:'synthetic fixture'}],
          reasoningMode,seed:29,maxTokens:64,returnMetadata:true}));
        assert.equal(r.content,'39');assert.equal(r.executionStatus,'completed');
        assert.equal(r.verificationVerdict,'unverified');assert.equal(capacityLedger.reservedRamMb,0);
        assert.ok(!JSON.stringify(r).includes('SYNTHETIC_HIDDEN'));
      }
      await assert.rejects(generateLocalChat({tier:'9B',messages:[],reasoningMode:'on',returnMetadata:true}),/Invalid reasoning/);
      console.log('STUDY_INTEGRATION_OK');process.exit(0);`;
    const result=spawnSync(process.execPath,['--import','./tests/fixtures/provider-mocks.mjs','--input-type=module','-e',script],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,
      env:{...process.env,CHLOQ_PRIVATE_FIXTURE:'1',CHLOQ_REASONING_STUDY:'1',CHLOQ_STUDY_CONTEXT:'1024',
        CHLOQ_LOW_MEMORY_PROFILE:'0',CHLOQ_EXPERIMENTAL_LOW_CPU:'0',CHLOQ_EXPERIMENTAL_K_CACHE:'f16',CHLOQ_KEYSTORE_DIR:directory}});
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/STUDY_INTEGRATION_OK/);
    const audit=fs.readFileSync(path.join(directory,'request-audit.jsonl'),'utf8');
    assert.ok(!audit.includes('SYNTHETIC_HIDDEN'));assert.ok(!audit.includes('synthetic fixture'));
    assert.ok(audit.split('\n').filter(Boolean).every(row=>JSON.parse(row).url.startsWith('http://127.0.0.1:8080/')));
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
