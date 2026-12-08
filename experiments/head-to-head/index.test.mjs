import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureRecords,buildIndex} from './index.mjs';
test('index retrieves a late record from the bounded public fixture',()=>{
  const index=buildIndex(fixtureRecords());
  try {
    assert.equal(index.count(),1024);
    const got=index.find('glassriver beacon',12000);
    assert.deepEqual(got.map(x=>[x.id,x.revision]),[['row-1010',2]]);
    assert.equal(index.find('amberriver beacon',12000).length,0);
    assert.equal(index.find('glassriver beacon',12).length,0);
    assert.equal(index.find('something absent',12000).length,0);
  }finally{index.close();}
});
test('duplicates, unbounded results, and ambiguous syntax are refused',()=>{
  assert.throws(()=>buildIndex([{id:'a',revision:1,text:'x'},{id:'a',revision:1,text:'y'}]));
  const index=buildIndex([{id:'a',revision:1,text:'bright lamp'}]);
  try{
    assert.throws(()=>index.find('unknown OR *',801));
    assert.throws(()=>index.find('lamp',12001));
  }finally{index.close();}
});

test('restricts index candidates before ranking and limiting results',()=>{
  const index=buildIndex([{id:'z-approved',revision:2,text:'whiteriver beacon'},
    ...Array.from({length:8},(_,i)=>({id:'earlier-'+i,revision:1,text:'whiteriver beacon'}))]);
  try {
    assert.ok(index.find('whiteriver beacon',12000).every(row=>row.id!=='z-approved'));
    assert.deepEqual(index.find('whiteriver beacon',12000,{allowedIds:['z-approved']}).map(row=>row.id),['z-approved']);
    assert.deepEqual(index.find('whiteriver beacon',12000,{allowedIds:[]}),[]);
  }finally{index.close();}
});
