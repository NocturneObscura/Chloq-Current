import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveModelAssets,modelTierFromCommand} from '../backend/modelAssets.js';
const manifest=JSON.parse(fs.readFileSync(new URL('../backend/models.json',import.meta.url),'utf8'));
const options={registry:manifest,projectRoot:'/public/chloq',env:{},homeDir:'/public/home'};
const invalid=error=>error.code==='ASSET_CONFIGURATION_INVALID'&&error.message==='ASSET_CONFIGURATION_INVALID';

test('default/custom model paths and split hashes resolve once without mutating the manifest',()=>{
  const original=structuredClone(manifest),assets=resolveModelAssets(options);
  assert.equal(assets.modelDir,'/public/chloq/models');
  const custom=resolveModelAssets({...options,env:{CHLOQ_MODEL_DIR:'/public/asset space/$literal`name',CHLOQ_LLAMA_BIN:'/public/bin/custom llama'}});
  for(const [tier,model] of Object.entries(manifest.tiers)) {
    assert.equal(custom.tiers[tier].path,custom.modelDir+'/'+model.path.slice(7));
    assert.deepEqual(custom.tiers[tier].files.map(file=>file.sha256),[model.sha256,...Object.values(model.companionSha256??{})]);
    assert.ok(Object.isFrozen(custom.tiers[tier].files));
  }
  assert.equal(custom.tiers['7B'].companionPaths.length,1);assert.equal(custom.runtimePath,'/public/bin/custom llama');
  assert.deepEqual(manifest,original);assert.ok(Object.isFrozen(custom));
});


test('the default runtime follows the supplied home without searching PATH',()=>{
  const registry=structuredClone(manifest);
  registry.runtime.executable=null;
  assert.equal(resolveModelAssets({...options,registry,env:{PATH:'/untrusted'}}).runtimePath,'/public/home/.local/bin/llama');
  assert.equal(resolveModelAssets({...options,registry,homeDir:'/other/home'}).runtimePath,'/other/home/.local/bin/llama');
  assert.throws(()=>resolveModelAssets({...options,registry,env:{CHLOQ_LLAMA_BIN:''}}),invalid);
  registry.runtime.executable='/public/configured/llama';
  assert.equal(resolveModelAssets({...options,registry}).runtimePath,'/public/configured/llama');
  delete registry.runtime.executable;
  assert.throws(()=>resolveModelAssets({...options,registry}),invalid);
});

test('explicit invalid paths and asset/data/source overlaps fail with fixed errors',()=>{
  for(const value of ['',false,'relative','~/.models','/','/public','/public/chloq','/public/chloq/backend/assets','/public/chloq/.git/assets','/public/home/.chloq/models','/public/home/.local/share/chloq/project-memory/assets','/public/new\nline'])
    assert.throws(()=>resolveModelAssets({...options,env:{CHLOQ_MODEL_DIR:value}}),invalid);
  for(const value of ['',false,'llama','/public/bin/\rllama'])
    assert.throws(()=>resolveModelAssets({...options,env:{CHLOQ_LLAMA_BIN:value}}),invalid);
  assert.throws(()=>resolveModelAssets({...options,env:{CHLOQ_MODEL_DIR:'/public/assets',CHLOQ_PROJECT_MEMORY_DIR:'/public/assets/notes'}}),invalid);
  assert.throws(()=>resolveModelAssets({...options,env:{CHLOQ_MODEL_DIR:'/public/assets',CHLOQ_KEYSTORE_DIR:'/public/assets/keys'}}),invalid);
  assert.throws(()=>resolveModelAssets({...options,env:{CHLOQ_MODEL_DIR:'/public/'+'x'.repeat(4080)}}),invalid);
  const explicit=resolveModelAssets({...options,runtimePath:'/public/explicit',env:{CHLOQ_LLAMA_BIN:'/public/other'}});assert.equal(explicit.runtimePath,'/public/explicit');
});

test('manifest traversal, aliases, duplicate files, malformed hashes and incomplete companion declarations refuse',()=>{
  for(const value of ['models/../outside.gguf','/outside.gguf','model.gguf','models//3b/a.gguf','models/3b/./a.gguf','models/3b/a\\b.gguf']) {
    const registry=structuredClone(manifest);registry.tiers['3B'].path=value;assert.throws(()=>resolveModelAssets({...options,registry}),invalid);
  }
  for(const mutate of [r=>r.tiers['3B'].sha256='bad',r=>r.tiers['7B'].companionPaths=[],
    r=>r.tiers['7B'].companionSha256={},r=>r.tiers['7B'].companionPaths=new Array(1),
    r=>r.tiers['4B'].path=r.tiers['3B'].path]) {
    const registry=structuredClone(manifest);mutate(registry);assert.throws(()=>resolveModelAssets({...options,registry}),invalid);
  }
});

test('only one exact registered primary argument grants a tier, with serve as the command',()=>{
  const assets=resolveModelAssets({...options,env:{CHLOQ_MODEL_DIR:'/public/assets'}}),primary=assets.tiers['7B'].path;
  assert.equal(modelTierFromCommand(['custom runtime','serve','--model',primary],assets),'7B');
  for(const args of [['runtime','serve','--model',primary+'.other'],['runtime','serve','--model',assets.tiers['7B'].companionPaths[0]],
    ['runtime','serve','--model','/public/assets/7b/unknown.gguf'],['runtime','serve','--model',primary,'--model',primary],
    ['runtime','other','serve','--model',primary],['runtime','serve','--model='+primary],
    ['runtime','serve','--model',primary,'--model=/outside.gguf'],['runtime','serve','--model',primary,'-m','/outside.gguf'],
    ['runtime','serve','--model',primary,'-m=/outside.gguf'],['runtime','serve','--model',primary,'-m/outside.gguf']])assert.equal(modelTierFromCommand(args,assets),null);
});
