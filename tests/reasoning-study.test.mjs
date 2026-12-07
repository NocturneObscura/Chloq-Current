import test from 'node:test';
import assert from 'node:assert/strict';
import {reasoningSettings,studyCompletion,studySafetyAdmission} from '../backend/reasoningStudy.js';
import {requestedRuntimeProfile,runtimeProfileMatches} from '../backend/runtimeProfile.js';
import {probeContext} from '../backend/contextProbe.js';
import {reasoningCases,scoreReasoningCase,deriveStudyBudget,studyPromotion} from '../backend/reasoningBenchmark.js';

test('study safety fails closed on unavailable memory and temperature',()=>{
  assert.equal(studySafetyAdmission({cpu_temp_celsius:84.9,ram_available_mb:900}),true);
  for(const metrics of [{},{cpu_temp_celsius:50},{ram_available_mb:1000},
    {cpu_temp_celsius:85,ram_available_mb:1000},{cpu_temp_celsius:50,ram_available_mb:899},
    {cpu_temp_celsius:50,ram_available_mb:NaN},{cpu_temp_celsius:50,ram_available_mb:Infinity},
    {cpu_temp_celsius:50,ram_available_mb:'1000'}]) assert.equal(studySafetyAdmission(metrics),false);
});

test('study controls preserve legacy defaults and reject unsupported experiments',()=>{
  assert.equal(reasoningSettings({tier:'4B'}),null);
  for(const request of [{tier:'9B',mode:'on'},{tier:'4B',mode:'maybe'},{tier:'3B',mode:'on',seed:42}])
    assert.throws(()=>reasoningSettings(request,true));
  assert.throws(()=>reasoningSettings({tier:'4B',mode:'on'},false));
  const on=reasoningSettings({tier:'4B',mode:'on',seed:29},true);
  assert.deepEqual(on.template,{enable_thinking:true});
  assert.equal(on.sampler.temperature,0.6); assert.equal(on.sampler.top_p,0.95);
  assert.equal(on.sampler.top_k,20); assert.equal(on.sampler.seed,29);
  assert.equal(reasoningSettings({tier:'4B',mode:'off'},true).sampler.temperature,0.7);
  assert.equal(reasoningSettings({tier:'3B',mode:'on'},true).sampler.top_k,0);
});
test('study profile is exact, separately gated and conflicts fail closed',()=>{
  for(const context of ['1024','2048']){
    const p=requestedRuntimeProfile({CHLOQ_REASONING_STUDY:'1',CHLOQ_STUDY_CONTEXT:context});
    const args=['--ctx-size',context,'--batch-size','128','--ubatch-size','64',
      '--cache-type-k','f16','--cache-type-v','f16','--threads','2','--threads-batch','2','--poll','0','--poll-batch','0'];
    assert.equal(runtimeProfileMatches(args,p),true);
    assert.equal(runtimeProfileMatches(args,requestedRuntimeProfile()),false);
    assert.equal(runtimeProfileMatches([...args,'--poll','0'],p),false);
  }
  for(const extra of [{CHLOQ_STUDY_CONTEXT:'4096'},{CHLOQ_LOW_MEMORY_PROFILE:'1'},
    {CHLOQ_EXPERIMENTAL_K_CACHE:'q8_0'},{CHLOQ_EXPERIMENTAL_LOW_CPU:'1'}])
    assert.throws(()=>requestedRuntimeProfile({CHLOQ_REASONING_STUDY:'1',...extra}));
});
test('reasoning never masquerades as a final answer or verification',()=>{
  const data=(content,finish_reason='stop',reasoning_content)=>({choices:[{message:{content,reasoning_content},finish_reason}]});
  const r=studyCompletion(data('<think>hidden synthetic reasoning</think>42'),'on');
  assert.equal(r.content,'42');assert.equal(r.executionStatus,'completed');assert.equal(r.verificationVerdict,'unverified');
  assert.ok(!JSON.stringify(r).includes('hidden synthetic'));
  for(const d of [data('<think>unfinished','length'),data('', 'length','hidden'),data('<think>x</think>','stop')]){
    assert.equal(studyCompletion(d,'on').executionStatus,'incomplete');
    assert.equal(studyCompletion(d,'on').hasFinalAnswer,false);
  }
  assert.equal(studyCompletion(data('42','length'),'off').incompleteReason,'output_cap');
  assert.equal(studyCompletion(data('42','unknown'),'off').executionStatus,'incomplete');
});
test('ambiguous reasoning boundaries cannot manufacture a completed final answer',()=>{
  const response=content=>({choices:[{message:{content},finish_reason:'stop'}]});
  for(const content of ['orphan</think>42','<think>one</think><think>two</think>42',
    '<think><think>nested</think></think>42','42<think>trace</think>43',
    '<THINK>trace</THINK>42','<think >trace</think>42']){
    const result=studyCompletion(response(content),'on');
    assert.equal(result.executionStatus,'incomplete',content);
    assert.equal(result.content,'',content);
    assert.equal(result.hasFinalAnswer,false,content);
    assert.equal(result.incompleteReason,'invalid_reasoning_boundary',content);
    assert.equal(result.verificationVerdict,'unverified',content);
  }
  assert.equal(studyCompletion(response(' \n<think>public trace</think> \n42'),'on').content,'42');
  const separate=studyCompletion({choices:[{message:{reasoning_content:'public trace',content:'42'},finish_reason:'stop'}]},'on');
  assert.equal(separate.content,'42');assert.equal(separate.executionStatus,'completed');
  assert.ok(!JSON.stringify(separate).includes('public trace'));
});
test('token probe receives exactly the generation thinking options',async()=>{
  let captured;
  const fetchImpl=async(url,o)=>{
    if(url.endsWith('apply-template')){captured=JSON.parse(o.body);return new Response(JSON.stringify({prompt:'formatted'}));}
    return new Response(JSON.stringify(url.endsWith('tokenize')?{tokens:[1]}:{default_generation_settings:{n_ctx:1024}}));
  };
  await probeContext({messages:[{role:'user',content:'x'}],maxTokens:32,template:{enable_thinking:true},fetchImpl});
  assert.deepEqual(captured.chat_template_kwargs,{enable_thinking:true});
  await assert.rejects(probeContext({messages:[],maxTokens:1,template:{enable_thinking:'yes'},fetchImpl}),/INVALID_CONTEXT_TEMPLATE/);
});
test('case coverage, incomplete failure and blinded pending review are explicit',()=>{
  assert.equal(reasoningCases.length,24);
  assert.equal(new Set(reasoningCases.map(c=>c.id)).size,24);
  for(const category of ['arithmetic','logic','physics','dependent'])
    assert.equal(reasoningCases.filter(c=>c.category===category).length,6);
  const done=content=>({content,executionStatus:'completed',completion:{finishReason:'stop'}});
  assert.equal(scoreReasoningCase('a1',done('39')).verdict,'pass');
  assert.equal(scoreReasoningCase('a1',done('40')).verdict,'fail');
  assert.equal(scoreReasoningCase('p5',done('exactly 3 seconds')).verdict,'pending_review');
  assert.equal(scoreReasoningCase('a1',{...done('39'),completion:{finishReason:'length'}}).verdict,'fail');
  assert.throws(()=>scoreReasoningCase('missing',done('x')));
});
test('measured caps are context and time bounded with preregistered derating',()=>{
  const input={promptTokens:100,contextTokens:1024,promptSpeed:50,generationSpeed:5,startupMs:10000};
  const r=deriveStudyBudget(input); assert.equal(r.maxTokens,552);
  assert.equal(deriveStudyBudget({...input,contextTokens:200}).maxTokens,100);
  for(const change of [{generationSpeed:0},{promptSpeed:NaN},{derate:1},{startupMs:170000},{contextTokens:100}])
    assert.equal(deriveStudyBudget({...input,...change}).admitted,false);
});
test('promotion requires complete reviewed coverage, category floors and explicit safety',()=>{
  const make=()=>[17,29,43].map(seed=>({seed,safetyVerified:true,inventedPrecision:false,
    scores:reasoningCases.map(c=>({caseId:c.id,category:c.category,verdict:'pass'}))}));
  assert.equal(studyPromotion(make()).eligible,true);
  for(const mutate of [p=>p[0].scores.pop(),p=>p[0].seed=29,p=>p[0].safetyVerified=false,
    p=>p[0].inventedPrecision=true,p=>delete p[0].inventedPrecision,p=>p[0].scores[0].verdict='pending_review',
    p=>{p[0].scores[0].verdict='fail';p[0].scores[1].verdict='fail';}]){
    const passes=make();mutate(passes);assert.equal(studyPromotion(passes).eligible,false);
  }
  const flipped=make();flipped[0].scores[0].verdict='fail';assert.equal(studyPromotion(flipped).flipRate,1/24);
});
test('truncated reasoning delimiters never expose trace as completed final content',()=>{
  for(const content of ['<think','<think\nsynthetic trace','</think',
    '<think>first</think><think\nsecond trace','<think><think\ntrace</think>42']){
    const result=studyCompletion({choices:[{message:{content},finish_reason:'stop'}]},'on');
    assert.equal(result.executionStatus,'incomplete',content);
    assert.equal(result.content,'',content);
    assert.equal(result.incompleteReason,'invalid_reasoning_boundary',content);
    assert.equal(result.reasoningPresent,true,content);
  }
});
