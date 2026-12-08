import test from 'node:test';
import assert from 'node:assert/strict';
import {applyProposal} from './compile.mjs';
const data={kind:'quantity-rows-v1',unit:'unit',rows:[
  {id:'L',value:-3,tags:[]},{id:'M',value:0,tags:[]},{id:'U',value:4,tags:[]},{id:'B',value:0,tags:['blocked']}
]};
test('strict comparisons and exclusion preserve exact selected ids',()=>assert.deepEqual(applyProposal(['ok','>','-3','<','4','blocked'],data),{status:'ok',ids:['M']}));
test('inclusive bounds retain exact endpoints',()=>assert.deepEqual(applyProposal(['ok','>=','-3','<=','4','blocked'],data),{status:'ok',ids:['L','M','U']}));
test('one-sided limit is explicit',()=>assert.deepEqual(applyProposal(['ok','-','-','<','0','-'],data),{status:'ok',ids:['L']}));
test('conflicting policy refuses selection',()=>assert.deepEqual(applyProposal(['conflict','-','-','-','-','-'],data),{status:'conflict',ids:[]}));
test('malformed proposal is not guessed into a rule',()=>{
  for(const p of [['ok','<','-3','<=','4','-'],['ok','-','3','<=','4','-'],['ok','>=','0.5','<=','4','-'],
    ['ok','>=','-0','<=','4','-'],['ok','-','-','-','-','-'],['conflict','>','-3','<','4','blocked'],
    ['ok','>','5','<','4','-'],['ok','>','-3','<','4','invalid tag'],null])assert.equal(applyProposal(p,data),null);
});
