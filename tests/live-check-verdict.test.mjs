import test from 'node:test';
import assert from 'node:assert/strict';
import {liveFixturePassed} from '../scripts/lib/live_check_verdict.mjs';
const result={execution_status:'completed',model_used:'local:structured-tool',web_augmented:false};
test('declared approximate roots accept rounding differences but reject wrong values or trailing claims',()=>{
  const expected={value:5.568327996831707,tolerance:1e-12};
  assert.equal(liveFixturePassed(200,{...result,output:'5.568327996831708\nPrecision: IEEE754_double'},expected),true);
  for(const output of ['5.568328','5.568327996831708 invented','NaN','Infinity','5.568327996831708 m'])
    assert.equal(liveFixturePassed(200,{...result,output},expected),false);
  assert.equal(liveFixturePassed(200,{...result,output:'0.050000000000001'},'0.05'),false,'exact decimals remain exact');
});
test('live fixture grading rejects incorrect numerical prefixes and same-line claims',()=>{
  assert.equal(liveFixturePassed(200,{...result,output:'0.05\nPrecision: exact_decimal'},'0.05'),true);
  for(const output of ['0.0509','0.05 is not the answer','0.05invented',null,5])
    assert.equal(liveFixturePassed(200,{...result,output},'0.05'),false);
});
test('tool acceptance requires actual execution identity and HTTP outcome',()=>{
  const good={...result,output:'120 s\nPrecision: IEEE754_double'};
  assert.equal(liveFixturePassed(200,good,'120 s'),true);
  for(const override of [{model_used:'9B'},{execution_status:'blocked'},{web_augmented:true}])
    assert.equal(liveFixturePassed(200,{...good,...override},'120 s'),false);
  assert.equal(liveFixturePassed(500,good,'120 s'),false);
  assert.equal(liveFixturePassed(400,{},null),false);
  assert.equal(liveFixturePassed(200,{},null),false);
});
test('rejection acceptance requires the declared error and no successful execution',()=>{
  const error='Invalid task payload';
  assert.equal(liveFixturePassed(400,{error},null,error),true);
  for(const override of [{error:'Unrelated failure'},{output:'answer'},
    {model_used:'9B'},{execution_status:'completed'}])
    assert.equal(liveFixturePassed(400,{error,...override},null,error),false);
  assert.equal(liveFixturePassed(500,{error},null,error),false);
});
