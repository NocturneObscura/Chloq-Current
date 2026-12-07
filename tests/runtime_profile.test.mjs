import test from 'node:test';
import assert from 'node:assert/strict';
import { requestedRuntimeProfile, runtimeProfileMatches } from '../backend/runtimeProfile.js';
test('low CPU candidate requires reduced profile and exact warm identity',()=>{
  assert.throws(()=>requestedRuntimeProfile({CHLOQ_EXPERIMENTAL_LOW_CPU:'1'}));
  assert.throws(()=>requestedRuntimeProfile({CHLOQ_EXPERIMENTAL_LOW_CPU:'bad'}));
  const p=requestedRuntimeProfile({CHLOQ_LOW_MEMORY_PROFILE:'1',CHLOQ_EXPERIMENTAL_LOW_CPU:'1'});
  const args=['--ctx-size','1024','--batch-size','128','--ubatch-size','64','--cache-type-k','f16','--cache-type-v','f16',
    '--threads','2','--threads-batch','2','--poll','0','--poll-batch','0'];
  assert.equal(runtimeProfileMatches(args,p),true);
  assert.equal(runtimeProfileMatches(args,requestedRuntimeProfile({CHLOQ_LOW_MEMORY_PROFILE:'1'})),false);
  assert.equal(runtimeProfileMatches(args.slice(0,-8),p),false);
  assert.equal(runtimeProfileMatches([...args,'--threads','6'],p),false);
  for(const flag of ['--threads','--threads-batch','--poll','--poll-batch']) {
    const changed=[...args];changed[changed.indexOf(flag)+1]='999';
    assert.equal(runtimeProfileMatches(changed,p),false,flag+' mismatch');
    assert.equal(runtimeProfileMatches([...args,flag,args[args.indexOf(flag)+1]],p),false,flag+' duplicate');
  }
});
test('experimental cache and context profile identity is exact', () => {
  const p=requestedRuntimeProfile({ CHLOQ_LOW_MEMORY_PROFILE:'1', CHLOQ_EXPERIMENTAL_K_CACHE:'q8_0' });
  const args=['--ctx-size','1024','--batch-size','128','--ubatch-size','64','--cache-type-k','q8_0','--cache-type-v','f16','--threads','6'];
  assert.equal(runtimeProfileMatches(args,p),true);
  assert.equal(runtimeProfileMatches(args,requestedRuntimeProfile({})),false);
  assert.equal(runtimeProfileMatches([...args,'--ctx-size','1024'],p),false);
  assert.equal(runtimeProfileMatches([],p),false);
  assert.throws(()=>requestedRuntimeProfile({ CHLOQ_EXPERIMENTAL_K_CACHE:'q8_0' }));
});
test('ordinary runtime requires exactly one explicit six-thread flag',()=>{
 const p=requestedRuntimeProfile({}),args=['--ctx-size','4096','--batch-size','2048','--ubatch-size','512','--cache-type-k','f16','--cache-type-v','f16'];
 assert.equal(runtimeProfileMatches(args,p),false);
 assert.equal(runtimeProfileMatches([...args,'--threads','6'],p),true);
 for(const extra of [['--threads','2'],['--threads'],['--threads','6','--threads','6'],['--threads','6','-t','2'],['--threads','6','-t2'],['--threads','6','--threads=2']])assert.equal(runtimeProfileMatches([...args,...extra],p),false);
});
