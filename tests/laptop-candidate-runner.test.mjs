import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const runner=new URL('../scripts/run_laptop_candidate_cases.mjs',import.meta.url);
test('public candidate runner rejects arbitrary ranges and input before any launch',()=>{
  for(const args of [[],['--run','--from=0'],['--run','--from=51'],['--run','--from=2','extra'],['--run','/tmp/prompt']]){
    const result=spawnSync(process.execPath,[fileURLToPath(runner),...args],{encoding:'utf8',timeout:3000});
    assert.notEqual(result.status,0);assert.match(result.stderr,/Use --run --from=1..50/);
    assert.equal(result.stdout,'');
  }
});
test('runner stays sequential and never treats output text as correctness',()=>{
  const source=fs.readFileSync(runner,'utf8');
  assert.match(source,/await new Promise/);
  assert.match(source,/unverified_requires_rubric_review/);
  assert.match(source,/if\(result.safety\)/);
  assert.match(source,/admitted===false/);
  assert.doesNotMatch(source,/writeFile|appendFile|GEMINI_API|NVIDIA_API|Promise\.all/);
});
