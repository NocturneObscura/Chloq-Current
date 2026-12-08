import assert from 'node:assert/strict';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('a checkout without either approved frontend refuses startup', {timeout:10000},async()=>{
  const root=new URL('../',import.meta.url);
  const hidden=[new URL('frontend/index.html',root),new URL('backend/public/index.html',root)].map(fileURLToPath);
  const source=`
    import fs from 'node:fs';
    const hidden=new Set(${JSON.stringify(hidden)});
    const exists=fs.existsSync,lstat=fs.lstatSync;
    fs.existsSync=function(value){return !hidden.has(String(value))&&exists.call(this,value);};
    fs.lstatSync=function(value,options){
      if(!hidden.has(String(value)))return lstat.call(this,value,options);
      if(options?.throwIfNoEntry===false)return undefined;
      throw Object.assign(Error('Synthetic missing frontend index'),{code:'ENOENT'});
    };
    await import(${JSON.stringify(new URL('backend/server.js',root).href)});
  `;
  const home=await mkdtemp(join(tmpdir(),'chloq-missing-frontend-'));
  const child=spawn(process.execPath,['--input-type=module','-e',source],{
    env:{...process.env,HOME:home,USERPROFILE:home,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
      CHLOQ_KEYSTORE_DIR:join(home,'keys'),CHLOQ_PROJECT_MEMORY_DIR:join(home,'notes')},
    stdio:['ignore','pipe','pipe']
  });
  const closed=once(child,'close');
  let stdout='',stderr='';
  child.stdout.setEncoding('utf8').on('data',chunk=>{
    stdout=(stdout+chunk).slice(-8192);
    if(stdout.includes('Web Application running'))child.kill();
  });
  child.stderr.setEncoding('utf8').on('data',chunk=>{stderr=(stderr+chunk).slice(-8192);});
  const timer=setTimeout(()=>child.kill(),5000);
  try {
    const [exit,signal]=await closed;
    assert.doesNotMatch(stdout,/Web Application running/);
    assert.equal(signal,null);
    assert.notEqual(exit,0);
    assert.match(stderr,/FRONTEND_ASSETS_UNAVAILABLE/);
  } finally {
    clearTimeout(timer);
    if(child.exitCode===null&&child.signalCode===null)child.kill();
    await closed.catch(()=>{});
    await rm(home,{recursive:true,force:true});
  }
});
