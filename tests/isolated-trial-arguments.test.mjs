import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Rejected arguments must never reach hardware admission or an inference scope.
test('isolated model experiment rejects arbitrary modes, tiers and prompts before preflight',()=>{
  const root=fileURLToPath(new URL('..',import.meta.url));
  for(const args of [[],['--unsafe'],['--run','4B'],['--run','9B','extra'],
    ['--run','/tmp/not-a-model'],['--check','1B','arbitrary-synthetic-prompt']]){
    const result=spawnSync(process.execPath,['scripts/isolated_9b_trial.mjs',...args],
      {cwd:root,encoding:'utf8',timeout:3000,maxBuffer:8192});
    assert.equal(result.error,undefined);
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Use --check or --run/);
    assert.equal(result.stdout,'');
    assert.ok(!result.stderr.includes('phase":"preflight'));
  }
});
