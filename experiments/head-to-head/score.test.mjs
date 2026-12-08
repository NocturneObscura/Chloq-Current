import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {score,arms} from './score.mjs';
const corpus=JSON.parse(readFileSync(new URL('./cases.json',import.meta.url)));
const hex='6'.repeat(64);
function receipt(){
  return {version:1,match:{host:'local-fixture',modelSha:hex,runtimeSha:hex,settingsSha:hex,context:4096,
    repetition:1,phase:'cold',tools:'none'},runs:arms.map(arm=>({arm,version:'fixture-'+arm,observed:{host:'local-fixture',modelSha:hex,runtimeSha:hex,settingsSha:hex,context:4096},records:corpus.map(c=>({
      id:c.id,status:'completed',elapsedMs:2500,output:JSON.stringify(c.expected),
      evidence:{ref:'receipt-'+arm+'-'+c.id,rawInference:true,cold:true,outsideConnections:0,cleanup:true}
    }))}))};
}
test('scores all arms and never declares a universal winner',()=>{
  const r=score(corpus,receipt());
  assert.deepEqual(r.arms.map(a=>a.correctWithin45s),[12,12,12]);
  assert.equal(r.arms[0].comparable,12);
  assert.equal(Object.hasOwn(r,'winner'),false);
});
test('wrong answer, late output and disallowed egress are failures, not dropped trials',()=>{
  const input=receipt(), rows=input.runs[0].records;
  rows[0].output='{"answer":"wrong"}';rows[1].elapsedMs=45001;rows[2].evidence.outsideConnections=1;
  const v=score(corpus,input).arms[0];
  assert.equal(v.correctWithin45s,9);
  assert.equal(v.observedEgress,1);
  assert.equal(v.total,12);
});
test('unsupported smaller context is reported without an accuracy win',()=>{
  const input=receipt();input.runs[1].records=corpus.map(c=>({id:c.id,status:'unsupported'}));
  const v=score(corpus,input).arms[1];
  assert.equal(v.unsupported,12);assert.equal(v.comparable,0);assert.equal(v.answerAccuracy,null);
});
test('duplicates, missing, and replayed evidence fail before scoring',()=>{
  const base=receipt();
  for(const mutate of [
    x=>{x.runs[0].records.pop();},x=>{x.runs[1].records[1].id=x.runs[1].records[0].id;},
    x=>{x.runs[1].records[1].evidence.ref=x.runs[0].records[0].evidence.ref;},
    x=>{x.match.modelSha='missing';},x=>{x.runs[1].observed.context=8192;},x=>{x.runs.reverse();x.runs[0].arm=x.runs[1].arm;}
  ]){
    const x=structuredClone(base);mutate(x);assert.throws(()=>score(corpus,x));
  }
});
test('mocked, warm or unobserved runs and malformed answers cannot earn credit',()=>{
  const x=receipt(), raw=x.runs[2].records;
  raw[0].evidence.rawInference=false;raw[1].evidence.cold=false;raw[2].evidence.outsideConnections=null;
  raw[3].output+=' extra';raw[4].evidence.cleanup=false;
  const v=score(corpus,x).arms[2];assert.equal(v.correctWithin45s,7);assert.equal(v.comparable,8);
});
