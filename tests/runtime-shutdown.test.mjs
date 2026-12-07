import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('idle shutdown stops admission and leaves no pending local reservations',()=>{
  const result=spawnSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    const read=fs.readFileSync;
    fs.readFileSync=function(file,...args){if(String(file).endsWith('/logs/llama-server.pid'))throw Error('No real process in shutdown fixture');return read.call(this,file,...args);};
    import {shutdownLocalRuntime,generateLocalChat,localRuntimeBusy} from './backend/localRuntime.js';
    import {capacityLedger} from './backend/capacityLedger.js';
    const result=await shutdownLocalRuntime();
    assert.equal(result.status,'stopped');assert.equal(result.pending,0);
    assert.equal(localRuntimeBusy(),false);assert.equal(capacityLedger.reservedRamMb,0);
    globalThis.fetch=()=>{throw Error('Shutdown must not start new work');};
    await assert.rejects(generateLocalChat({tier:'1B',messages:[]}),/shutting down/);
  `],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr);
});
