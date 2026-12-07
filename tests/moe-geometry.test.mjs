import test from 'node:test';
import assert from 'node:assert/strict';
import {moeStorageGeometry} from '../scripts/lib/moe_geometry.mjs';
test('selected-expert geometry cannot be mistaken for total storage',()=>{
  const record={metadata:{'general.architecture':'granitemoe','granitemoe.expert_count':32,'granitemoe.expert_used_count':8},
    fileBytes:2100,payloadStart:100,tensors:[{name:'token_embd.weight',offset:0,dimensions:[4,4]},
      {name:'blk.0.ffn_up_exps.weight',offset:1000,dimensions:[4,4,32]}]};
  const result=moeStorageGeometry(record);
  assert.equal(result.expertRegionBytes,1000);assert.equal(result.selectedExpertRegionBytes,250);
  assert.equal(result.totalPayloadRegionBytes,2000);assert.equal(result.sharedRegionBytes,1000);
  assert.match(result.scope,/not peak RAM/);
  for(const metadata of [{'general.architecture':'llama'},
    {...record.metadata,'granitemoe.expert_used_count':33}])assert.throws(()=>moeStorageGeometry({...record,metadata}));
  assert.throws(()=>moeStorageGeometry({...record,tensors:[{name:'blk.0.ffn_up_exps.weight',offset:0,dimensions:[4,4,16]}]}));
});
