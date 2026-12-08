import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

for(const failure of ['EIO','ENOENT'])test('model inventory survives '+failure+' and never returns private paths', {timeout:15000}, async()=>{
  const home=await mkdtemp(path.join(os.tmpdir(),'chloq-model-status-'));
  const registry=JSON.parse(await readFile(new URL('../backend/models.json',import.meta.url),'utf8'));
  const canary='CHLOQ_TEST_PRIVATE_ASSET_LOCATION';
  const modelDir=path.join(home,canary,'models');
  const runtime=path.join(home,canary,'native','llama');
  const model=path.join(modelDir,registry.tiers['1B'].path.slice('models/'.length));
  await mkdir(path.dirname(model),{recursive:true});
  await writeFile(model,'not a model, file observation only');
  const prelude=`
    import fs from 'node:fs';
    const target=${JSON.stringify(model)};
    const observe=fs.lstatSync;
    fs.lstatSync=function(file,...options){
      if(file===target){
        fs.lstatSync=observe;fs.unlinkSync(target);
        if(${JSON.stringify(failure)}==='EIO')throw Object.assign(Error('Synthetic I/O failure'),{code:'EIO'});
      }
      return observe.call(this,file,...options);
    };
    await import(${JSON.stringify(new URL('../backend/server.js',import.meta.url).href)});
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',prelude],{
    env:{...process.env,HOME:home,USERPROFILE:home,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
      CHLOQ_MODEL_DIR:modelDir,CHLOQ_LLAMA_BIN:runtime,CHLOQ_KEYSTORE_DIR:path.join(home,'keys'),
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
    const observed=await status();
    if(failure==='EIO'){
      assert.equal(observed.status,503);
      assert.deepEqual(await observed.json(),{error:'MODEL_STATUS_UNAVAILABLE'});
    }
    const retried=failure==='EIO'?await status():observed;
    assert.equal(retried.status,200);
    const serialized=await retried.text();
    assert.equal(serialized.includes(canary),false,'inventory response must not include configured asset locations');
    const inventory=JSON.parse(serialized);
    assert.equal(Object.hasOwn(inventory,'modelDir'),false);
    assert.equal(inventory.runtime.present,false);
    for(const tier of Object.values(inventory.tiers)){
      assert.equal(Object.hasOwn(tier,'path'),false);
      assert.equal(Object.hasOwn(tier,'companionPaths'),false);
      assert.equal(Object.hasOwn(tier,'files'),false);
    }
    assert.equal(inventory.tiers['1B'].state,'missing');
    assert.equal(inventory.tiers['3B'].id,'smollm3-3b');
    assert.equal(inventory.tiers['3B'].admission.boundedSwapMb,0);
    assert.equal(inventory.capabilities.scope,'advisory_snapshot');
  }finally{
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await finished;
    await rm(home,{recursive:true,force:true});
  }
});
