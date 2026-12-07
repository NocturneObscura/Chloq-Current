import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleVerifiedResults } from '../backend/verifiedAssembly.js';
test('unresolved assembly preserves execution states independently of verdicts',()=>{
  const graph={tasks:['completed','blocked','failed','cancelled','missing'].map(id=>({id,dependencies:[]}))};
  const results=Object.fromEntries(['completed','blocked','failed','cancelled'].map(executionStatus=>
    [executionStatus,{executionStatus,verdict:'insufficient_evidence',reason:'SYNTHETIC_UNRESOLVED'}]));
  const answer=assembleVerifiedResults(graph,results);
  assert.deepEqual(answer.unresolved.map(item=>item.executionStatus),['completed','blocked','failed','cancelled','unavailable']);
  assert.ok(answer.unresolved.every(item=>item.verdict==='insufficient_evidence'));
  assert.equal(answer.supported.length,0);
});
test('assembly keeps supported portions and explicit unresolved leaves', () => {
  const graph = {tasks:[{id:'a',dependencies:[]},{id:'b',dependencies:[]}]};
  const answer=assembleVerifiedResults(graph,{a:{executionStatus:'completed',verdict:'supported',outputs:{value:13}},b:{executionStatus:'completed',verdict:'insufficient_evidence',outputs:{value:0},reason:'QUOTE_MISSING'}});
  assert.equal(answer.status,'partial');assert.equal(answer.supported.length,1);
  assert.equal(answer.unresolved[0].reason,'QUOTE_MISSING');assert.equal(answer.factualTruthCertified,false);
  assert.ok(!JSON.stringify(answer.supported).includes('"value":0'));
});
test('assembled supported calculations preserve precision rather than implying exactness', () => {
  const graph={tasks:[{id:'unit',dependencies:[]}]};
  const answer=assembleVerifiedResults(graph,{unit:{executionStatus:'completed',verdict:'supported',
    outputs:{value:2.5,unit:'m'},precision:'IEEE754_double'}});
  assert.equal(answer.supported[0].precision,'IEEE754_double');
  const unknown=assembleVerifiedResults(graph,{unit:{executionStatus:'completed',verdict:'supported',outputs:{value:2.5}}});
  assert.equal(unknown.supported[0].precision,null);
});
