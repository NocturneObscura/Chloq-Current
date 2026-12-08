import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp,rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const server = new URL('../../backend/server.js',import.meta.url).href;
const loader = `
let application;
export function initialize(data){application=data.server;}
export async function resolve(specifier,context,next){
  const resolved=await next(specifier,context);
  if(context.parentURL===application && specifier==='./hardwareVector.js')
    return {url:resolved.url+'?held-live-metrics',shortCircuit:true};
  return resolved;
}
export function load(url,context,next){
  const suffix='?held-live-metrics';
  if(!url.endsWith(suffix))return next(url,context);
  const target=JSON.stringify(url.slice(0,-suffix.length));
  return {format:'module',shortCircuit:true,source:
    'export * from '+target+'; import {getSystemMetrics as measure} from '+target+
    '; export async function getSystemMetrics(...args){if(globalThis.holdNextMetric){' +
    'const hold=globalThis.holdNextMetric;globalThis.holdNextMetric=null;await hold();}' +
    'return measure(...args);}'};
}`;
const childScript = `
import {register} from 'node:module';
import {Server} from 'node:http';
register(new URL('data:text/javascript,'+encodeURIComponent(${JSON.stringify(loader)})),{
  parentURL:import.meta.url,data:{server:${JSON.stringify(server)}}
});
let release;
process.on('message',message=>{
  if(message==='arm'){
    globalThis.holdNextMetric=()=>new Promise(resolve=>{
      release=resolve;
      process.send('metrics-entered');
    });
    process.send('armed');
  }else if(message==='release'){
    release();
    process.disconnect();
  }
});
const close=Server.prototype.close;
Server.prototype.close=function(...args){
  const result=close.apply(this,args);
  if(release&&process.connected)process.send('server-closing-with-metrics-held');
  return result;
};
await import(${JSON.stringify(server)});
`;

for (const route of ['/api/metrics','/api/models']) test('source Stop drains '+route+' without retaining keep-alive', {
  skip:process.platform!=='linux',timeout:12000
},async()=>{
  const scratch=await mkdtemp(path.join(os.tmpdir(),'chloq-stop-active-metrics-'));
  const p=spawn(process.execPath,['--input-type=module','-e',childScript],{
    env:{...process.env,CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',HOME:scratch,USERPROFILE:scratch,
      CHLOQ_KEYSTORE_DIR:path.join(scratch,'keys'),CHLOQ_PROJECT_MEMORY_DIR:path.join(scratch,'projects')},
    stdio:['ignore','pipe','pipe','ipc']
  });
  const finished=once(p,'close');
  const cancellation=new AbortController();
  let stderr='';
  p.stderr.setEncoding('utf8').on('data',s=>{stderr=(stderr+s).slice(-1000);});
  function signal(expected){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{p.off('message',receive);reject(Error('No app evidence: '+expected+' '+stderr));},3000);
      function receive(actual){if(actual===expected){clearTimeout(timer);p.off('message',receive);resolve();}}
      p.on('message',receive);
    });
  }
  try{
    const port=await new Promise((resolve,reject)=>{
      let text='';
      const timer=setTimeout(()=>reject(Error('No app port '+stderr)),4000);
      p.stdout.setEncoding('utf8').on('data',s=>{
        text+=s;
        const match=/running at http:\/\/localhost:(\d{1,5})/.exec(text);
        if(match){clearTimeout(timer);resolve(Number(match[1]));}
      });
    });
    const armed=signal('armed');p.send('arm');await armed;
    const entered=signal('metrics-entered');
    const response=fetch('http://127.0.0.1:'+port+route,{signal:cancellation.signal,redirect:'error'});
    response.catch(()=>{});await entered;
    const closing=signal('server-closing-with-metrics-held');
    assert.equal(p.kill('SIGTERM'),true);
    await closing;
    assert.equal(p.exitCode,null);
    p.send('release');
    const reply=await response;
    assert.equal(reply.status,200);
    assert.equal(reply.headers.get('connection'),'close','the draining response must not leave an idle keep-alive');
    const body=await reply.json();
    if(route==='/api/metrics')assert.equal(body.platform,'linux');
    assert.equal(typeof (body.observed_at??body.capabilities?.observedAt),'string');
    assert.deepEqual(await finished,[0,null]);
    await assert.rejects(fetch('http://127.0.0.1:'+port+route,{signal:AbortSignal.timeout(800)}));
  }finally{
    cancellation.abort();
    if(p.exitCode===null&&p.signalCode===null)p.kill('SIGKILL'); // Failure cleanup only.
    await finished.catch(()=>{});
    await rm(scratch,{recursive:true,force:true});
  }
});
