import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {getResidentTier} from '../backend/modelRegistry.js';
test('resident memory credit requires matching PID, start time and boot identity',()=>{
  const read=fs.readFileSync,realpath=fs.realpathSync,root=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'');
  const pid=77777777,bootId='11111111-1111-1111-1111-111111111111';
  let identity={pid,startTime:'123',bootId},wrongExecutable=false;
  const runtime='/public/fixture-runtime';
  fs.realpathSync=function(file,...args){
    if(String(file)===runtime)return runtime;
    if(String(file)===`/proc/${pid}/exe`)return wrongExecutable?'/public/other-runtime':runtime;
    return realpath.call(this,file,...args);
  };
  const modelPath=`${root}/models/public-fixture.gguf`;
  fs.readFileSync=function(file,...args){
    const name=String(file);
    if(name.endsWith('/logs/llama-server.pid'))return String(pid);
    if(name.endsWith('/logs/llama-server.pid.identity')){if(identity===null)throw Error('No identity');return JSON.stringify(identity);}
    if(name===`/proc/${pid}/cmdline`)return `llama\0serve\0--model\0${modelPath}\0`;
    if(name===`/proc/${pid}/stat`)return `${pid} (llama) ${['S',...Array(18).fill('0'),'123'].join(' ')}`;
    if(name==='/proc/sys/kernel/random/boot_id')return bootId;
    return read.call(this,file,...args);
  };
  try{
    const status={runtime:{executable:runtime},tiers:{'3B':{path:modelPath}}};
    for(const invalid of [null,{pid,startTime:'0',bootId},{pid:pid+1,startTime:'123',bootId},
      {pid,startTime:'123',bootId:'22222222-2222-2222-2222-222222222222'}]){
      identity=invalid;assert.equal(getResidentTier(status),null);
    }
    identity={pid,startTime:'123',bootId};assert.equal(getResidentTier(status),'3B');
    wrongExecutable=true;assert.equal(getResidentTier(status),null);
  }finally{fs.readFileSync=read;fs.realpathSync=realpath;}
});
