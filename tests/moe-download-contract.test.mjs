import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('MoE artifact download is pinned bounded and refuses overwrite',()=>{
  const source=fs.readFileSync(new URL('../scripts/download_granite_moe.mjs',import.meta.url),'utf8');
  for(const value of ['850160576','d1057c7e1300230a3d9d06278a74e01bc5267708',
    '2e9e6946fbeb63f7cdc39a302979988daf04a9c9651fdcc0fc1df6f2aa05d459',
    '5000000000',"fs.openSync(partial,'wx'",'available<1156','temperature>=85','600000','Existing candidate',
    'received!==bytes','storageBytes(root)'])assert.ok(source.includes(value));
  assert.doesNotMatch(source,/HF_TOKEN|trust_remote_code|Authorization|rm -rf/);
});
