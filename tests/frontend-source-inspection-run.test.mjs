import test from 'node:test';import assert from 'node:assert/strict';
import {frontend} from './fixtures/final-memory-harness.mjs';
function bridge(f){const events=[],token={};f.context.window.chloqSearchSources={beginTurn(){events.push('begin');return token;},accept(t,id,r){assert.equal(t,token);events.push(['accept',id,r.taskId]);},mount(t){assert.equal(t,token);events.push('mount');},endTurn(t){assert.equal(t,token);events.push('end');},reset(){events.push('reset');}};return events;}
test('normal execution passes original task response to inspector before final mount, separately from history',async()=>{
 const f=frontend({responses:{1:{taskId:1,web_augmented:true,source_inspection:{status:'available',packet:{snippet:'PUBLIC_SOURCE_ONLY'}},output:'PUBLIC_MODEL_ANSWER'}}});
 const events=bridge(f);await f.send();assert.deepEqual(events,['begin',['accept',1,1],'mount','end']);
 assert.ok(!JSON.stringify(f.history()).includes('PUBLIC_SOURCE_ONLY'));assert.ok(JSON.stringify(f.history()).includes('PUBLIC_MODEL_ANSWER'));
 f.run('resetConversation()');assert.equal(events.at(-1),'reset');
});
test('unavailable worker can still publish retrieved source metadata without claiming model completion',async()=>{
 const f=frontend({responses:{1:{taskId:1,web_augmented:true,source_inspection:{status:'available',packet:{}},execution_status:'unavailable',output:'No model available',model_used:'none'}}});
 const events=bridge(f);await f.send();assert.deepEqual(events,['begin',['accept',1,1],'mount','end']);assert.equal(f.history().length,0);
});
test('private turns never begin source inspection',async()=>{
 const f=frontend();const events=bridge(f);f.run('setConversationPrivacy(true)');events.length=0;await f.send();assert.deepEqual(events,[]);
});
