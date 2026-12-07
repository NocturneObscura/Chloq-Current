import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {processIdentity} from '../backend/processIdentity.js';

const api=async()=>{
  assert.ok(fs.existsSync(new URL('../backend/runtimeAccess.js',import.meta.url)), 'runtime authorization module must exist');
  return import('../backend/runtimeAccess.js');
};
const denied=error=>error.message==='RUNTIME_ACCESS_UNAVAILABLE'&&error.code==='RUNTIME_ACCESS_UNAVAILABLE'&&!error.cause;
async function fixture(work){
  const {createRuntimeAuthorization,runtimeAuthorization}=await api();
  const parent=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-runtime-access-'));
  const directory=path.join(parent,'runtime-auth');
  try{
    const authFile=createRuntimeAuthorization({directory});
    const identity={...processIdentity(process.pid),authFile};
    const args=['llama','serve','--api-key-file',authFile,'--cors-origins','localhost','--no-webui','--log-disable'];
    const options={directory,readArgs:()=>args};
    await work({createRuntimeAuthorization,runtimeAuthorization,parent,directory,authFile,identity,args,options});
  }finally{fs.rmSync(parent,{recursive:true,force:true});}
}

test('fresh private runtime key authenticates without placing its value in argv',()=>fixture(f=>{
  assert.match(path.basename(f.authFile),/^[a-f0-9]{32}\.key$/);
  assert.equal(fs.statSync(f.directory).mode&0o777,0o700);
  assert.equal(fs.statSync(f.authFile).mode&0o777,0o600);
  assert.equal(fs.statSync(f.authFile).nlink,1);
  const text=fs.readFileSync(f.authFile,'utf8');assert.match(text,/^[a-f0-9]{64}\n$/);
  assert.deepEqual(f.runtimeAuthorization(f.identity,f.options),{Authorization:'Bearer '+text.trim()});
  assert.ok(!f.args.join('\0').includes(text.trim()));
  const second=f.createRuntimeAuthorization({directory:f.directory});
  assert.notEqual(second,f.authFile);assert.notEqual(fs.readFileSync(second,'utf8'),text);
}));

test('existing insecure or symbolic authorization directories refuse without chmod',()=>fixture(f=>{
  fs.chmodSync(f.directory,0o755);
  assert.throws(()=>f.createRuntimeAuthorization({directory:f.directory}),denied);
  assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);
  assert.equal(fs.statSync(f.directory).mode&0o777,0o755);
  const link=path.join(f.parent,'alias');fs.symlinkSync(f.directory,link);
  assert.throws(()=>f.createRuntimeAuthorization({directory:link}),denied);
}));

test('unsafe key modes, links, symlinks and key paths cannot authorize runtime access',()=>fixture(f=>{
  fs.chmodSync(f.authFile,0o644);assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);
  fs.chmodSync(f.authFile,0o600);const hard=path.join(f.parent,'hard');fs.linkSync(f.authFile,hard);
  assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);fs.unlinkSync(hard);
  const original=path.join(f.parent,'original');fs.renameSync(f.authFile,original);fs.symlinkSync(original,f.authFile);
  assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);
  for(const authFile of [original,path.join(f.directory,'not-a-key'),path.join(f.directory,'..','a'.repeat(32)+'.key'),null])
    assert.throws(()=>f.runtimeAuthorization({...f.identity,authFile},f.options),denied);
}));

test('empty, truncated, oversized, malformed and multi-key files fail closed',()=>fixture(f=>{
  for(const content of ['', 'a'.repeat(63)+'\n', 'a'.repeat(64), 'g'.repeat(64)+'\n',
    'a'.repeat(64)+'\n'+'b'.repeat(64)+'\n', 'a'.repeat(65)+'\n', '#'+ 'a'.repeat(63)+'\n']){
    fs.writeFileSync(f.authFile,content);assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);
  }
}));

test('non-ASCII bytes cannot be normalized into an apparently valid bearer key',()=>fixture(f=>{
  const bytes=Buffer.from('a'.repeat(64)+'\n');bytes[0]=0xe1;
  fs.writeFileSync(f.authFile,bytes);
  assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);
}));

test('missing, changed and unreadable process identity cannot release an authorization header',()=>fixture(f=>{
  for(const identity of [null,{}, {...f.identity,pid:1},{...f.identity,startTime:'0'}, {...f.identity,bootId:'bad'}])
    assert.throws(()=>f.runtimeAuthorization(identity,f.options),denied);
  assert.throws(()=>f.runtimeAuthorization(f.identity,{...f.options,readIdentity:()=>{throw Error('sensitive cause');}}),denied);
  let observations=0;
  assert.throws(()=>f.runtimeAuthorization(f.identity,{...f.options,readIdentity:()=>({
    ...f.identity,startTime:++observations===1?f.identity.startTime:'0'})}),denied);
}));

test('authentication, origin, UI and privacy argv conflicts cannot authorize access',()=>fixture(f=>{
  const replacements=[
    f.args.filter(arg=>arg!=='--api-key-file'),
    [...f.args,'--api-key','public-sentinel'],[...f.args,'--api-key=public-sentinel'],
    [...f.args,'--api-key-file',f.authFile],[...f.args,'--api-key-file='+f.authFile],
    f.args.map(arg=>arg===f.authFile?path.join(f.directory,'b'.repeat(32)+'.key'):arg),
    [...f.args,'--cors-origins','*'],[...f.args,'--cors-origins=*'],
    f.args.filter(arg=>arg!=='--no-webui'),[...f.args,'--webui'],[...f.args,'--ui=true'],[...f.args,'--no-webui=false'],
    f.args.filter(arg=>arg!=='--log-disable'),[...f.args,'--log-disable=false'],[...f.args,'--slot-save-path','public-path'],
    [...f.args,'--log-file=public-path']
  ];
  for(const args of replacements)assert.throws(()=>f.runtimeAuthorization(f.identity,{...f.options,readArgs:()=>args}),denied);
  let observations=0;
  assert.throws(()=>f.runtimeAuthorization(f.identity,{...f.options,readArgs:()=>++observations===1?f.args:[...f.args,'--webui']}),denied);
}));

test('key mutation during validation and accessor failures return only a fixed refusal',()=>fixture(f=>{
  let observations=0;
  assert.throws(()=>f.runtimeAuthorization(f.identity,{...f.options,readIdentity:()=>{
    if(++observations===2)fs.writeFileSync(f.authFile,'b'.repeat(64)+'\n');return f.identity;
  }}),denied);
  assert.throws(()=>f.runtimeAuthorization({...f.identity,get authFile(){throw Error('secret sentinel');}},f.options),denied);
  assert.throws(()=>f.runtimeAuthorization(f.identity,{...f.options,readArgs:()=>{throw Error('secret sentinel');}}),denied);
}));

test('descriptor close failures cannot expose filesystem causes',()=>fixture(f=>{
  const close=fs.closeSync;
  fs.closeSync=fd=>{
    const isKey=fs.readlinkSync(`/proc/self/fd/${fd}`)===f.authFile;
    close(fd);if(isKey)throw Error('private filesystem cause');
  };
  try{assert.throws(()=>f.runtimeAuthorization(f.identity,f.options),denied);}
  finally{fs.closeSync=close;}
}));
