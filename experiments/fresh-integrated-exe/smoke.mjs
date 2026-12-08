import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
const fixture=path.resolve(process.argv[2]);
const home=path.resolve('home');
fs.mkdirSync(path.join(home,'stage-parent'),{mode:0o700,recursive:true});
const args=['bootstrap.cjs','--linux-build-control',fixture,path.resolve('windows-app-readiness.js'),path.resolve('node-license.txt')];
const run=(args)=>spawn(process.execPath,args,{env:{PATH:process.env.PATH,HOME:home,CHLOQ_HOST:'0.0.0.0',CHLOQ_PORT:'11111',GEMINI_API_KEY:'not-a-key'},stdio:['pipe','pipe','pipe']});
let child=run(args), log='',err='';
const exit=new Promise(resolve=>child.once('exit',resolve));
child.stdout.setEncoding('utf8').on('data',s=>log+=s);
child.stderr.setEncoding('utf8').on('data',s=>err+=s);
try {
  let match;
  for(let i=0;i<100;i++) {
    match=/http:\/\/localhost:(\d+)/.exec(log);
    if(match||child.exitCode!==null) break;
    await sleep(50);
  }
  assert.ok(match, JSON.stringify({log,err,code:child.exitCode}));
  assert.match(log,/"mode":"software_only"/);
  assert.notEqual(match[1],'11111');
  const endpoint='http://127.0.0.1:'+match[1];
  async function get(route,body) {
    return fetch(endpoint+route,{signal:AbortSignal.timeout(4000),...(body?{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
  }
  const ui=await get('/');assert.equal(ui.status,200);assert.match(await ui.text(),/CHLOQ/);
  const script=await get('/app.js');assert.equal(script.status,200);assert.match(script.headers.get('content-type'),/^text\/javascript/);
  const denied=await get('/api/orchestrate',{prompt:'Local only',executionMode:'cloud',outboundPermissions:{cloud:false,web:false}});
  assert.equal(denied.status,403);assert.equal((await denied.json()).error,'OUTBOUND_CLOUD_DENIED');
  const grant=await get('/api/orchestrate',{prompt:'cloud test',executionMode:'cloud',outboundPermissions:{cloud:true,web:true}});
  const grantBody=await grant.json();assert.equal(grant.status,503);assert.equal(grantBody.error,'OUTBOUND_CONFIG_DENIED');
  const hello=await get('/api/execute-task',{taskId:1,description:'hello',hub:'local',selected_model:'local:greeting-rule',outboundPermissions:{cloud:false,web:false}});
  assert.equal(hello.status,200);assert.equal((await hello.json()).llm_inference,false);
  assert.equal(fs.readdirSync(path.join(home,'stage-parent')).length,1);
  child.stdin.write('S');
  assert.equal(await Promise.race([exit,sleep(4000,'timeout',{ref:false})]),0);
  assert.match(log,/\"event\":\"private_shell_stop\",\"reason\":\"explicit\"/);
  assert.deepEqual(fs.readdirSync(path.join(home,'stage-parent')),[]);
  console.log('Linux source controls passed: loopback UI, local-only denial, explicit cloud grant denial, deterministic local hello, explicit private-pipe Stop cleanup.');
} finally { if(child.exitCode===null)child.kill('SIGKILL'); }
