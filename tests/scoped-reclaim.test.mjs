import test from 'node:test';
import assert from 'node:assert/strict';
import {reclaimTarget} from '../scripts/scoped_memory_reclaim.mjs';
test('reclaim cannot target host, other users, parent scopes or arbitrary paths',()=>{
  const own='/user.slice/user-1000.slice/user@1000.service/app.slice/app-test-123.scope';
  assert.equal(reclaimTarget(`0::${own}`,1000),`/sys/fs/cgroup${own}`);
  for(const p of ['/','/user.slice',own.replace('user-1000','user-1001'),`${own}/child`,
    own.replace('app-test-123.scope','../other.scope'),own.replace('app-test-123.scope','session.scope')])
    assert.throws(()=>reclaimTarget(`0::${p}`,1000));
  assert.throws(()=>reclaimTarget(`0::${own}`,0));
});
