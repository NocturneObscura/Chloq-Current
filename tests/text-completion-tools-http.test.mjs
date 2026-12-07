import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

for(const mode of ['local-no-cloud','permitted-cloud','private'])test(`unexecuted tool response is never a local completion: ${mode}`,async()=>{
  const root=fileURLToPath(new URL('..',import.meta.url));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-tool-completion-'));
  const child=spawn(process.execPath,['--import','./tests/fixtures/tool-completion-mocks.mjs','backend/server.js'],{
    cwd:root,env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',CHLOQ_KEYSTORE_DIR:dir,
      GEMINI_API_KEY:mode==='local-no-cloud'?'':'public-synthetic-key',GOOGLE_API_KEY:'',NVIDIA_API_KEY:'',
      CHLOQ_PRIVATE_FIXTURE:mode==='private'?'1':'0',CHLOQ_REASONING_STUDY:'0',CHLOQ_LOW_MEMORY_PROFILE:'0',CHLOQ_EXPERIMENTAL_LOW_CPU:'0'},
    stdio:['ignore','pipe','pipe']});
  let logs='';const collect=c=>{logs=(logs+c).slice(-65536);};child.stderr.on('data',collect);
  try{
    const base=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('fixture startup timeout: '+logs)),10000);
      child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve(`http://127.0.0.1:${m[1]}`);}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('fixture exited: '+logs));});
    });
    for(const marker of ['PUBLIC_VALID_FINAL','PUBLIC_TOOL_CALL','PUBLIC_LEGACY_CALL']){
      const response=await fetch(base+'/api/execute-task',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:1,description:marker,hub:'local',complexity:20,reasoning_type:'simple_qa',
          needs_web:false,selected_model:'smollm3-3b',...(mode==='private'?{privateMode:true}:{})}),signal:AbortSignal.timeout(10000)});
      const result=await response.json();
      assert.equal(response.status,200,JSON.stringify(result));
      if(marker==='PUBLIC_VALID_FINAL'){
        assert.equal(result.execution_status,'completed');assert.equal(result.executed_hub,'local');
        assert.equal(result.output,'PUBLIC_FINAL_SENTINEL');
      }else if(mode==='permitted-cloud'){
        assert.equal(result.execution_status,'completed');assert.equal(result.executed_hub,'cloud');
        assert.equal(result.output,'CLOUD_OK');assert.notEqual(result.model_used,'smollm3-3b');
      }else{
        assert.equal(result.execution_status,'unavailable');assert.equal(result.executed_hub,null);
        assert.equal(result.model_used,'none');
      }
      assert.equal(/PUBLIC_PARTIAL_SENTINEL|PUBLIC_UNEXECUTED/.test(JSON.stringify(result)),false);
      const inventory=await(await fetch(base+'/api/models')).json();
      assert.equal(inventory.capacity.reservedRamMb,0);
    }
    const audit=fs.readFileSync(path.join(dir,'request-audit.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(audit.filter(r=>r.kind==='tool-completion-fixture').length,3);
    if(mode==='private')assert.ok(audit.every(r=>r.url.startsWith('http://127.0.0.1:8080/')));
    assert.equal(/PUBLIC_UNEXECUTED|PUBLIC_PARTIAL_SENTINEL/.test(logs),false);
  }finally{
    if(child.exitCode===null&&child.signalCode===null){
      child.kill('SIGTERM');
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('owned fixture cleanup timeout'));},5000);
        child.once('exit',()=>{clearTimeout(timer);resolve();});});
    }
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
