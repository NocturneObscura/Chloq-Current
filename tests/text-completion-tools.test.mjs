import test from 'node:test';
import assert from 'node:assert/strict';
import {localResponseContent} from '../backend/runtimeCompletion.js';
import {cloudTextCompletion} from '../backend/cloudCompletion.js';
import {studyCompletion} from '../backend/reasoningStudy.js';

const response=extra=>({choices:[{finish_reason:'stop',message:{content:'PUBLIC_FINAL_SENTINEL',...extra}}]});
const unsupported=[
  {tool_calls:[{type:'function',function:{name:'PUBLIC_TOOL_SENTINEL',arguments:'PUBLIC_ARGUMENT_SENTINEL'}}]},
  {function_call:{name:'PUBLIC_TOOL_SENTINEL',arguments:'PUBLIC_ARGUMENT_SENTINEL'}},
  {tool_calls:{}},{tool_calls:''},{tool_calls:false},{tool_calls:0},
  {function_call:''},{function_call:false},{function_call:0},{function_call:[]}
];

test('local text and metadata callers reject unexecuted or malformed tool payloads even after stop',()=>{
  for(const extra of unsupported)for(const metadata of [false,true]){
    assert.throws(()=>localResponseContent(response(extra),{metadata}),error=>
      error.code==='LOCAL_RESPONSE_INCOMPLETE'&&!/PUBLIC_/.test(error.message));
  }
});

test('NVIDIA rejects malformed tool payloads as well as actual unexecuted calls',()=>{
  for(const extra of unsupported)assert.throws(()=>cloudTextCompletion(response(extra),'nvidia'),error=>
    error.code==='CLOUD_RESPONSE_INCOMPLETE'&&!/PUBLIC_/.test(error.message));
});

test('study cannot grade a stop response requiring an unsupported tool as a usable final',()=>{
  for(const extra of unsupported){
    const result=studyCompletion(response(extra),'off');
    assert.equal(result.executionStatus,'incomplete');
    assert.equal(result.hasFinalAnswer,false);
    assert.equal(result.content,'');
    assert.equal(result.incompleteReason,'unsupported_tool_payload');
    assert.equal(result.verificationVerdict,'unverified');
    assert.equal(/PUBLIC_/.test(JSON.stringify(result)),false);
  }
});

test('absent, null and empty tool metadata preserve final text and literal documentation tags',()=>{
  for(const extra of [{},{tool_calls:null},{tool_calls:[]},{function_call:null},{tool_calls:[],function_call:null}]){
    assert.equal(localResponseContent(response(extra)),'PUBLIC_FINAL_SENTINEL');
    assert.equal(cloudTextCompletion(response(extra),'nvidia').content,'PUBLIC_FINAL_SENTINEL');
    assert.equal(studyCompletion(response(extra),'off').executionStatus,'completed');
  }
  const literal={choices:[{finish_reason:'stop',message:{content:'Print the literal string "<think>" in this example.'}}]};
  assert.equal(localResponseContent(literal),literal.choices[0].message.content);
  assert.equal(cloudTextCompletion(literal,'nvidia').content,literal.choices[0].message.content);
  const capped={choices:[{finish_reason:'length',message:{content:'PUBLIC_PARTIAL'}}]};
  assert.equal(localResponseContent(capped,{metadata:true}),'PUBLIC_PARTIAL');
  assert.throws(()=>localResponseContent(capped),error=>error.code==='LOCAL_RESPONSE_INCOMPLETE');
});
