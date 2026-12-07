import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const runner=fileURLToPath(new URL('../scripts/check_trial_cancellation.mjs',import.meta.url));
test('live cancellation runner rejects uncontrolled arguments before workload',()=>{
  for(const args of [[],['--run','private input'],['--run','--tier=9B']]){
    const result=spawnSync(process.execPath,[runner,...args],{encoding:'utf8',timeout:5000});
    assert.notEqual(result.status,0);assert.match(result.stderr,/fixed public cancellation/);
    assert.doesNotMatch(result.stdout,/preflight|cancellation_check/);
  }
});
test('cancellation runner observes only owned scope and rejects unknown cleanup',()=>{
  const source=fs.readFileSync(runner,'utf8');
  assert.match(source,/chloq-rd9b-\$\{child.pid\}/);
  assert.match(source,/result\.completed===false/);
  assert.match(source,/state\.status===0/);
  assert.match(source,/scopeInactive\|\|scopeAbsent/);
  assert.doesNotMatch(source,/SIGKILL|pkill|rmSync|unlinkSync/);
});
