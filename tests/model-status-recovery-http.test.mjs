import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('a model disappearing during status polling does not take down the app', {timeout:15000}, async()=>{
  const home=await mkdtemp(path.join(os.tmpdir(),'chloq-model-status-'));
  const registry=JSON.parse(await readFile(new URL('../backend/models.json',import.meta.url),'utf8'));
  const modelDir=path.join(home,'models');
  const model=path.join(modelDir,registry.tiers['1B'].path.slice('models/'.length));
  await mkdir(path.dirname(model),{recursive:true});
  await writeFile(model,'not a model, file observation only');
  const prelude=`
    import fs from 'node:fs';
    const target=${JSON.stringify(model)};
    const observe=fs.statSync;
    fs.statSync=function(file,...options){
      if(file===target){fs.statSync=observe;fs.unlinkSync(target);}
      return observe.call(this,file,...options);
    };
    await import(${JSON.stringify(new URL('../backend/server.js',import.meta.url).href)});
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',prelude],{
    env:{...process.env,HOME:home,USERPROFILE:home,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
      CHLOQ_MODEL_DIR:modelDir,CHLOQ_KEYSTORE_DIR:path.join(home,'keys'),
      CHLOQ_PROJECT_MEMORY_DIR:path.join(home,'notes')},
    stdio:['ignore','pipe','pipe']
  });
  const finished=once(child,'close');
  let stdout='',stderr='';
  child.stderr.setEncoding('utf8').on('data',s=>{stderr=(stderr+s).slice(-2000);});
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('App startup timed out: '+stderr)),5000);
      child.once('close',()=>{clearTimeout(timer);reject(Error('App exited: '+stderr));});
      child.stdout.setEncoding('utf8').on('data',s=>{
        stdout+=s;
        const match=/running at http:\/\/localhost:(\d+)/.exec(stdout);
        if(match){clearTimeout(timer);resolve(match[1]);}
      });
    });
    const status=()=>fetch('http://127.0.0.1:'+port+'/api/models',{signal:AbortSignal.timeout(3000)});
    const failedObservation=await status();
    assert.equal(failedObservation.status,503);
    assert.deepEqual(await failedObservation.json(),{error:'MODEL_STATUS_UNAVAILABLE'});
    const retried=await status();
    assert.equal(retried.status,200);
    assert.equal((await retried.json()).tiers['1B'].state,'missing');
  }finally{
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await finished;
    await rm(home,{recursive:true,force:true});
  }
});
