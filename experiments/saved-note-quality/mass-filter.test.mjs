import assert from 'node:assert/strict';
import test from 'node:test';
import {filterApprovedMassRows} from './mass-filter.mjs';

const base=()=>({
  binding:{noteId:'indigo',noteRevision:'n2',ruleRevision:'r7'},
  note:{id:'indigo',revision:'n2',rows:[
    {name:'Lark',grams:8000},{name:'Fern',grams:10000},{name:'Gull',grams:12000}]},
  rule:{revision:'r7',lower:{grams:8000,inclusive:false},upper:{grams:12000,inclusive:false}},
});
const code=(value,expected)=>assert.equal(filterApprovedMassRows(value).code,expected);
test('strict endpoints exclude exactly 8 and 12 kg; note order is retained',()=>{
  const x=base();
  assert.deepEqual(filterApprovedMassRows(x),{status:'answered',names:['Fern']});
  x.note.rows.splice(1,0,{name:'Ibis',grams:11500});
  assert.deepEqual(filterApprovedMassRows(x),{status:'answered',names:['Ibis','Fern']});
});
test('inclusive and half-open bounds retain exactly the right endpoints',()=>{
  const x=base();
  x.rule.lower.inclusive=true;
  assert.deepEqual(filterApprovedMassRows(x).names,['Lark','Fern']);
  x.rule.upper.inclusive=true;
  assert.deepEqual(filterApprovedMassRows(x).names,['Lark','Fern','Gull']);
});
test('old selected note, different note ID, or superseded rule never produces an answer',()=>{
  for(const [key,value] of [['noteRevision','n1'],['noteId','alder'],['ruleRevision','r6']]){
    const x=base();x.binding[key]=value;
    code(x,'STALE_BINDING');
  }
});
test('units must be explicit integer grams without rounding or coercion',()=>{
  for(const val of ['8000',8000.5,-1,2**53,NaN,Infinity]){
    const x=base();x.note.rows[0].grams=val;
    code(x,'INVALID_TYPED_INPUT');
  }
});
test('no partial results from a broken table, duplicate names, or prose',()=>{
  let x=base();x.note.rows.push({name:'Old',kg:9});
  code(x,'INVALID_TYPED_INPUT');
  x=base();x.note.rows.push({name:'fERN',grams:9000});
  code(x,'INVALID_TYPED_INPUT');
  x=base();x.note.rows=new Array(2);x.note.rows[0]={name:'Only',grams:9000};
  code(x,'INVALID_TYPED_INPUT');
  x=base();x.rule='use more than 8 kg';
  code(x,'INVALID_TYPED_INPUT');
});
test('empty valid result differs from refused malformed bounds',()=>{
  const x=base();x.rule.lower.grams=13000;
  code(x,'INVALID_TYPED_INPUT');
  x.rule.upper.grams=14000;
  assert.deepEqual(filterApprovedMassRows(x),{status:'answered',names:[]});
});
