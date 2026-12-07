import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Fixed public cases through a real unmocked app. This is a tools/HTTP envelope,
// deliberately not a substitute for model reasoning or fifty model prompts.
const cases=[
  ['length','Convert 250 cm to m',2.5,'m'],
  ['mass','Convert 3 kg to g',3000,'g'],
  ['mass-fraction','Convert 250 g to kg',0.25,'kg'],
  ['time','Convert 120 s to min',2,'min'],
  ['signed-length','Convert -2 km to m',-2000,'m'],
  ['zero-length','Convert 0 m to cm',0,'cm'],
  ['plain-pi-root','square root of pi',1.7724538509055159,''],
  ['plain-e-root','cube root of e',1.3956124250860895,''],
  ['pi-power-root','square root of pi cubed',5.568327996831707,''],
  ['e-squared-root','square root of e squared',2.718281828459045,''],
  ['pi-cubed-root','cube root of pi cubed',3.141592653589793,''],
  ['decimal-power','x=0.1 and y=0.2; x^2+y^2=z','0.05',''],
  ['integer-power','x=2 and y=3; x^2+y^2=z','13',''],
  ['cubic-power','x=3 and y=4; x^3+y^3=z','91',''],
  ['kinetic','kinetic energy: mass=2 kg, velocity=3 m/s',9,'J'],
  ['negative-velocity','kinetic energy: mass=2 kg, velocity=-3 m/s',9,'J'],
  ['zero-velocity','kinetic energy: mass=2 kg, velocity=0 m/s',0,'J'],
  ['fractional-mass','kinetic energy: mass=0.5 kg, velocity=4 m/s',4,'J'],
  ['unsupported-compound','Convert 250 cm to m and research stock prices',null,'Unsupported structured request'],
  ['missing-gravity','Find weight of a 3kg object',null,'Unsupported structured request']
];
test('live supported tool envelope produces correct answers or explicitly records hardware blocks',async context=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-live-tool-envelope-'));
  const child=spawn(process.execPath,['backend/server.js'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,
      CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:directory,
      CHLOQ_ARCHITECTURE_V2:'1',CHLOQ_PHYSICS_TOOLS:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},
    stdio:['ignore','pipe','pipe']});
  let logs='';const collect=chunk=>{logs=(logs+chunk).slice(-65536);};child.stderr.on('data',collect);
  let blocked=0,completed=0,rejected=0;
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('startup timeout')),10000);
      child.stdout.on('data',chunk=>{collect(chunk);const match=logs.match(/localhost:(\d+)/);
        if(match){clearTimeout(timer);resolve(Number(match[1]));}});
      child.once('exit',()=>{clearTimeout(timer);reject(Error('candidate exited'));});
    });
    const base=`http://127.0.0.1:${port}`;
    for(const [id,description,expected,unitOrError] of cases){
      const started=performance.now();
      const response=await fetch(`${base}/api/execute-task`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({taskId:id,hub:'local',selected_model:'local:structured-tool',description}),signal:AbortSignal.timeout(5000)});
      const result=await response.json();let verdict;
      if(expected===null){assert.equal(response.status,400);assert.equal(result.error,unitOrError);
        assert.equal(result.output,undefined);assert.notEqual(result.execution_status,'completed');rejected++;verdict='expected-rejection';}
      else if(response.status===503){
        assert.equal(result.error,'Hardware admission rejected');
        assert.equal(result.execution_status,'unavailable');assert.equal(result.executed_hub,null);
        assert.equal(result.model_used,'none');assert.equal(result.web_augmented,false);
        blocked++;verdict='blocked-not-executed';
      }
      else{
        assert.equal(response.status,200);assert.equal(result.execution_status,'completed');
        assert.equal(result.model_used,'local:structured-tool');assert.equal(result.execution_kind,'deterministic_tool');
        assert.equal(result.llm_inference,false);assert.equal(result.web_augmented,false);
        const answer=result.verification.supported[0].outputs;
        if(typeof expected==='string')assert.equal(answer.value,expected);
        else assert.ok(Math.abs(answer.value-expected)<1e-12,`${id} incorrect numeric answer`);
        assert.equal(answer.unit??'',unitOrError);completed++;verdict='correct-tool-answer';
      }
      context.diagnostic(JSON.stringify({fixture:id,http:response.status,executor:result.model_used??'none',
        latencyMs:Math.round(performance.now()-started),verdict}));
    }
    const models=await (await fetch(`${base}/api/models`,{signal:AbortSignal.timeout(5000)})).json();
    assert.equal(models.capacity.reservedRamMb,0);assert.deepEqual(models.capacity.reservations,[]);
    assert.deepEqual(fs.readdirSync(directory),[]);
    assert.ok(!logs.includes('ERR_HTTP_HEADERS_SENT'));assert.equal(child.exitCode,null);
    context.diagnostic(JSON.stringify({total:cases.length,completed,rejected,blocked,
      acceptance:blocked?'incomplete':'passed',scope:'unmocked deterministic infrastructure only'}));
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('owned candidate cleanup timeout')),10000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});});}
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
