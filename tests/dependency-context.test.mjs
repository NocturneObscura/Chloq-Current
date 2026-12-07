import test from 'node:test';import assert from 'node:assert/strict';
import {validateDependencyContext} from '../backend/conversationContext.js';
import {executePrivateTask} from '../backend/privateExecution.js';
test('dependency context preserves exact whole strings with an explicit UTF8 byte limit',async()=>{
 for(const s of ['', '  <constraint>9</constraint> 🧭  ','🧭'.repeat(4096)])assert.equal(validateDependencyContext(s),s);
 for(const s of [null,undefined])assert.equal(validateDependencyContext(s),'');
 for(const [value,status] of [[{},400],[9,400],['🧭'.repeat(4096)+'a',413]]){
  assert.throws(()=>validateDependencyContext(value),e=>e.status===status);
  await assert.rejects(executePrivateTask({taskId:1,description:'PUBLIC',partialInput:value}),e=>e.status===status);
 }
});
