import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {getModelStatus} from '../backend/modelRegistry.js';

test('model and part paths must name regular files, not directories or aliases',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-registry-files-'));
  const old=process.env.CHLOQ_MODEL_DIR;process.env.CHLOQ_MODEL_DIR=root;
  try{
    const initial=getModelStatus();
    const file=initial.tiers['1B'].path;
    const part=file+'.part';
    const shard=initial.tiers['7B'];
    fs.mkdirSync(file,{recursive:true});
    fs.mkdirSync(part);
    let status=getModelStatus();
    assert.equal(status.tiers['1B'].state,'missing');
    assert.equal(status.tiers['1B'].sizeBytes,0);
    fs.rmdirSync(part);
    fs.writeFileSync(part,'1234');
    status=getModelStatus();
    assert.equal(status.tiers['1B'].state,'downloading');
    assert.equal(status.tiers['1B'].sizeBytes,4);
    fs.rmdirSync(file);
    fs.writeFileSync(file,'1234567');
    assert.equal(getModelStatus().tiers['1B'].sizeBytes,7);
    fs.mkdirSync(path.dirname(shard.path),{recursive:true});
    fs.writeFileSync(shard.path,'123');
    fs.mkdirSync(shard.companionPaths[0],{recursive:true});
    assert.equal(getModelStatus().tiers['7B'].state,'missing');
    fs.rmdirSync(shard.companionPaths[0]);
    fs.writeFileSync(shard.companionPaths[0],'123');
    assert.equal(getModelStatus().tiers['7B'].state,'ready');
    if(process.platform==='linux'){
      fs.unlinkSync(file);
      fs.symlinkSync(part,file);
      assert.equal(getModelStatus().tiers['1B'].state,'downloading');
    }
  }finally {
    if(old===undefined)delete process.env.CHLOQ_MODEL_DIR;else process.env.CHLOQ_MODEL_DIR=old;
    fs.rmSync(root,{recursive:true,force:true});
  }
});
