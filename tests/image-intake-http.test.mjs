import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{spawn}from'node:child_process';import{fileURLToPath}from'node:url';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO3ZC1sAAAAASUVORK5CYII=',SVG='data:image/svg+xml;base64,PHN2Zy8+';
async function fixture(run){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-image-intake-http-')),dir=path.join(temp,'keys');fs.mkdirSync(dir);
 const child=spawn(process.execPath,['--import','./tests/fixtures/image-intake-mocks.mjs','backend/server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_PORT:'0',CHLOQ_HOST:'127.0.0.1',CHLOQ_KEYSTORE_DIR:dir,CHLOQ_PROJECT_MEMORY_DIR:path.join(temp,'notes'),CHLOQ_ARCHITECTURE_V2:'1',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',NVIDIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let logs='';const collect=c=>logs=(logs+c).slice(-32768);child.stderr.on('data',collect);
 try{
  const base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('image fixture startup timeout')),10000);child.stdout.on('data',c=>{collect(c);const m=logs.match(/localhost:(\d+)/);if(m){clearTimeout(timer);resolve('http://127.0.0.1:'+m[1]);}});child.once('exit',()=>{clearTimeout(timer);reject(Error('image fixture early exit'));});});
  const post=async(route,body)=>{const response=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});return{status:response.status,data:await response.json()};};
  assert.equal((await post('keys/add',{provider:'gemini',key:'fixture-image-key'})).status,200);
  const rows=file=>{const p=path.join(dir,file);return fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};
  const events=()=>rows('image-events.jsonl'),audit=()=>rows('request-audit.jsonl');
  const prompt='PUBLIC inspect the provided image';
  const plan=async(extra={})=>{const r=await post('orchestrate',{prompt,hasImage:true,...extra});assert.equal(r.status,200);return r.data;};
  const work=p=>{const t=p.decomposition.tasks[0];return{taskId:t.id,description:t.description,hub:t.hub,needs_web:t.needs_web,reasoning_type:t.reasoning_type??'unknown',hub_hint:t.hub_hint,complexity:Number.isFinite(t.original_complexity)?t.original_complexity:null,selected_model:t.selected_model||undefined,allow9B:t.allow9B===true,interaction:p.metadata.interaction,privateMode:p.metadata.private_mode===true,privacyToken:p.metadata.privacy_token,conversationHistory:p.metadata.private_mode?[]:[{role:'user',content:prompt}]};};
  await run({post,events,audit,plan,work,prompt});
 }finally{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('image fixture cleanup timeout')),10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});}fs.rmSync(temp,{recursive:true,force:true});}
}
test('SVG cannot complete text-only under an issued image plan; valid retry retains its attempt',()=>fixture(async({post,events,audit,plan,work})=>{
 const p=await plan(),body=work(p),before=events().length,priorAudit=audit().length;
 const bad=await post('execute-task',{...body,imageData:SVG});
 if(bad.status!==400)console.log('PUBLIC_SVG_RED_OBSERVATION',JSON.stringify({status:bad.status,execution:bad.data.execution_status,geminiContents:events().slice(before).filter(e=>e.stage==='gemini').map(e=>e.contents)}));
 assert.equal(bad.status,400);assert.equal(bad.data.error,'IMAGE_INPUT_UNSUPPORTED');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
 const good=await post('execute-task',{...body,imageData:PNG});assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');assert.deepEqual(events().at(-1).contents.at(-1).parts.at(-1),{inlineData:{mimeType:'image/png',data:PNG.split(',')[1]}});
}));
test('known private image refusal precedes interaction publication and local/provider work',()=>fixture(async({post,events,audit,prompt})=>{
 const before=events().length,priorAudit=audit().length,r=await post('orchestrate',{prompt,privateMode:true,hasImage:true});
 if(r.status!==400)console.log('PUBLIC_PRIVATE_IMAGE_RED_OBSERVATION',JSON.stringify({status:r.status,plannedTasks:r.data.decomposition?.tasks?.length}));
 assert.equal(r.status,400);assert.equal(r.data.error,'PRIVATE_IMAGE_UNSUPPORTED');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
}));
test('canonical supported MIME transports preserve complete inline bytes',()=>fixture(async({post,events,plan,work})=>{
 for(const mime of ['image/png','image/jpeg','image/webp','image/heic','image/heif']){
  const p=await plan(),data=PNG.split(',')[1],r=await post('execute-task',{...work(p),imageData:`data:${mime};base64,${data}`});assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');assert.deepEqual(events().at(-1).contents.at(-1).parts.at(-1),{inlineData:{mimeType:mime,data}});
 }
}));
test('malformed image rejection happens before claim, search and credential resolution',()=>fixture(async({post,events,audit,plan,work})=>{
 for(const imageData of ['data:image/png;base64,','data:image/png;base64,YQ','data:image/png;base64,YR==','data:image/png;base64,YQ==junk','data:image/png;base64,YQ==\n','data:image/png;base64,YQ--','data:image/png;charset=utf8;base64,YQ==',123,{},'https://example.org/public.png']){
  const body=work(await plan()),before=events().length,priorAudit=audit().length,bad=await post('execute-task',{...body,imageData});assert.equal(bad.status,400,String(imageData));assert.equal(bad.data.error,'IMAGE_INPUT_INVALID');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
  const good=await post('execute-task',{...body,imageData:PNG});assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
 }
}));
test('planning image flag has an exact boolean contract',()=>fixture(async({post,prompt,events,audit})=>{
 for(const hasImage of [null,0,1,'false',[],{}]){const before=events().length,priorAudit=audit().length,r=await post('orchestrate',{prompt,hasImage});assert.equal(r.status,400);assert.equal(r.data.error,'IMAGE_INPUT_INVALID');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);}
 for(const extra of [{},{hasImage:false}])assert.equal((await post('orchestrate',{prompt,...extra})).status,200);
}));
test('raw image limit is 10MiB rather than the unrelated 1MiB route limit',()=>fixture(async({post,events,audit,plan,work})=>{
 const body=work(await plan()),max=10*1024*1024,over='data:image/png;base64,'+Buffer.alloc(max+1,1).toString('base64'),before=events().length,priorAudit=audit().length;
 const bad=await post('execute-task',{...body,imageData:over});assert.equal(bad.status,413);assert.equal(bad.data.error,'IMAGE_INPUT_LIMIT');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
 const data=Buffer.alloc(max,1).toString('base64'),good=await post('execute-task',{...body,imageData:'data:image/png;base64,'+data});assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');assert.equal(events().at(-1).contents.at(-1).parts.at(-1).inlineData.data,data);
}));

test('local/private image refusal leaves issued text task retry available',()=>fixture(async({post,plan,work,events,audit})=>{
 for(const privateMode of [false,true]){
  const p=await plan({hasImage:false,privateMode}),body=work(p),before=events().length,priorAudit=audit().length;
  assert.equal(body.hub,'local');const bad=await post('execute-task',{...body,imageData:PNG});assert.equal(bad.status,400);assert.equal(bad.data.error,privateMode?'PRIVATE_IMAGE_UNSUPPORTED':'IMAGE_INPUT_UNSUPPORTED');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
  const good=await post('execute-task',body);assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
 }
}));
test('undefined null and empty execution image values retain explicit no-image compatibility',()=>fixture(async({post,plan,work})=>{
 for(const imageData of [undefined,null,'']){const p=await plan({hasImage:false}),r=await post('execute-task',{...work(p),imageData});assert.equal(r.status,200);assert.equal(r.data.execution_status,'completed');}
}));
test('image planning preserves original request without any text-only planner or validator call',()=>fixture(async({plan,work,post,events,prompt})=>{
 const p=await plan();assert.equal(events().length,0,'image planning dispatched a text-only helper');assert.equal(p.decomposition.tasks.length,1);assert.equal(p.decomposition.tasks[0].description,prompt);assert.equal(p.metadata.decomposition_source,'intact_image_policy');
 const result=await post('execute-task',{...work(p),imageData:PNG});assert.equal(result.status,200);assert.equal(result.data.execution_status,'completed');assert.deepEqual(events().map(e=>e.stage),['gemini']);assert.ok(events()[0].contents.at(-1).parts[0].text.includes(prompt));
}));

test('image-bearing greetings and structured-looking prompts retain their full request',()=>fixture(async({plan,events})=>{
 for(const prompt of ['hello','Convert 250 cm to m',' PUBLIC image constraint 🧭 '+ '雪'.repeat(1800)]){
  const p=await plan({prompt});assert.equal(p.decomposition.tasks.length,1);assert.equal(p.decomposition.tasks[0].description,prompt);assert.equal(p.decomposition.tasks[0].hub,'cloud');assert.equal(events().length,0);
 }
}));
test('intact image with prior context and current facts keeps roles, search evidence and image together',()=>fixture(async({plan,work,post,events})=>{
 const prompt='PUBLIC research latest news and explain this image',prior=[{role:'user',content:'PUBLIC earlier constraint'}],p=await plan({prompt,conversationHistory:prior});assert.equal(events().length,0);
 const result=await post('execute-task',{...work(p),conversationHistory:[...prior,{role:'user',content:prompt}],imageData:PNG});assert.equal(result.status,200);assert.equal(result.data.execution_status,'completed');assert.deepEqual(events().map(e=>e.stage),['search','gemini']);const contents=events().at(-1).contents;assert.deepEqual(contents[0],{role:'user',parts:[{text:prior[0].content}]});assert.ok(contents.at(-1).parts[0].text.includes('PUBLIC_IMAGE_WEB_EVIDENCE'));assert.equal(contents.at(-1).parts.at(-1).inlineData.data,PNG.split(',')[1]);
}));
// Apply after intact image policy checkpoint; RED before presence implementation.
test('issued image cannot be omitted or replaced by a client flag; correct retry keeps its attempt',()=>fixture(async({plan,work,post,events,audit})=>{
 for(const imageData of [undefined,null,'']){
  const body=work(await plan()),before=events().length,priorAudit=audit().length;
  const bad=await post('execute-task',{...body,imageData,hasImage:true});
  assert.equal(bad.status,403);assert.equal(bad.data.error,'INTERACTION_IMAGE_MISMATCH');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
  const good=await post('execute-task',{...body,imageData:PNG});assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
 }
}));
test('an issued cloud text task refuses added image before dispatch and preserves its text retry',()=>fixture(async({plan,work,post,events,audit})=>{
 const p=await plan({hasImage:false,executionMode:'cloud'}),body=work(p);assert.equal(body.hub,'cloud','local-only image guard must not mask missing correspondence');
 const before=events().length,priorAudit=audit().length,bad=await post('execute-task',{...body,imageData:PNG});assert.equal(bad.status,403);assert.equal(bad.data.error,'INTERACTION_IMAGE_MISMATCH');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);
 const good=await post('execute-task',body);assert.equal(good.status,200);assert.equal(good.data.execution_status,'completed');
}));

test('unexpected image on another actual cloud task refuses before dispatch',()=>fixture(async({plan,work,post,events,audit})=>{
 const prompt='PUBLIC_MULTICLOUD independent text requests',p=await plan({prompt,hasImage:false});
 assert.equal(p.decomposition.tasks.length,3);
 assert.equal(p.metadata.final_answer_task_id,3);
 const t=p.decomposition.tasks[1];assert.equal(t.hub,'cloud');
 const body={...work(p),taskId:t.id,description:t.description,hub:t.hub,needs_web:t.needs_web,reasoning_type:t.reasoning_type??'unknown',hub_hint:t.hub_hint,complexity:t.original_complexity??null,selected_model:t.selected_model||undefined,allow9B:t.allow9B===true,conversationHistory:[{role:'user',content:prompt}]},before=events().length,priorAudit=audit().length;
 const bad=await post('execute-task',{...body,imageData:PNG});assert.equal(bad.status,403);assert.equal(bad.data.error,'INTERACTION_IMAGE_MISMATCH');assert.equal(events().length,before);assert.equal(audit().length,priorAudit);assert.equal((await post('execute-task',body)).data.execution_status,'completed');
}));
