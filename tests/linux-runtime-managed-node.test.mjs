import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const source=new URL('../scripts/start_model_server.sh',import.meta.url);

test('managed Linux model launch pins Node and standalone launch retains PATH', {skip:process.platform!=='linux'}, t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-managed-node-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const scripts=path.join(root,'scripts'),bin=path.join(root,'bin');
  fs.mkdirSync(scripts);fs.mkdirSync(bin);
  const shell=path.join(scripts,'start_model_server.sh'),missing=path.join(root,'missing-runtime');
  fs.copyFileSync(source,shell);
  fs.writeFileSync(path.join(bin,'node'),'#!/bin/sh\necho PATH_NODE_SENTINEL >&2\nexit 79\n',{mode:0o700});
  const rows=[['runtime','-','-',missing,'-'],['file','3B','primary',path.join(root,'missing-model.gguf'),'-']]
    .map(row=>row.join('\t')).join('\n')+'\n';
  fs.writeFileSync(path.join(scripts,'resolve_assets.mjs'),'process.stdout.write('+JSON.stringify(rows)+');\n');
  const run=overrides=>spawnSync('/bin/bash',[shell,'3B'],{encoding:'utf8',timeout:10000,
    env:{PATH:bin+':/usr/bin:/bin',HOME:root,...overrides}});
  const managed=run({CHLOQ_MANAGED_LAUNCH:'1',CHLOQ_MANAGED_NODE:process.execPath});
  assert.equal(managed.status,1,managed.error?.message??managed.stderr);
  assert.equal(managed.stderr,'llama.cpp runtime not found at '+missing+'\n');
  const unconfigured=run({CHLOQ_MANAGED_LAUNCH:'1',CHLOQ_MANAGED_NODE:'relative-node'});
  assert.equal(unconfigured.status,2);
  assert.equal(unconfigured.stderr,'MANAGED_NODE_UNAVAILABLE\n');
  const standalone=run({CHLOQ_MANAGED_LAUNCH:'0',CHLOQ_MANAGED_NODE:process.execPath});
  assert.equal(standalone.status,2);
  assert.equal(standalone.stderr,'PATH_NODE_SENTINEL\n');
  assert.equal(fs.existsSync(path.join(root,'logs')),false);
});
