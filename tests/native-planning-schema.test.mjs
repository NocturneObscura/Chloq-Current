import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
function run(script){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-planning-schema-'));try{return spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',script],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,CHLOQ_KEYSTORE_DIR:directory},encoding:'utf8',timeout:15000});}finally{fs.rmSync(directory,{recursive:true,force:true});}}
test('planner and validator bind native decoding to their static machine contracts',()=>{
 const result=run(`import assert from 'node:assert/strict';import {invokeModel} from './backend/modelInvocation.js';
 const base=globalThis.fetch,calls=[];globalThis.fetch=async(url,options)=>{if(String(url).endsWith('/v1/chat/completions'))calls.push(JSON.parse(options.body));return base(url,options);};
 for(const purpose of ['planner','validator'])await invokeModel({provider:'local',purpose,tier:'3B',messages:[{role:'user',content:'PUBLIC contract fixture'}],json:true});
 const planner=calls[0].response_format.schema,validator=calls[1].response_format.schema;
 assert.ok(planner,'planner needs a schema, not arbitrary JSON');assert.equal(planner.additionalProperties,false);assert.ok(planner.required.includes('tasks'));assert.equal(planner.properties.tasks.maxItems,5);
 const task=planner.properties.tasks.items;for(const key of ['id','description','complexity','reasoning_type','needs_web','depends_on'])assert.ok(task.required.includes(key));
 assert.deepEqual(task.properties.needs_web,{type:'boolean'});assert.deepEqual(task.properties.hub_hint.enum,['local','cloud']);
 assert.deepEqual(validator.required.sort(),['confidence','issues','valid']);assert.equal(validator.properties.valid.type,'boolean');assert.equal(validator.properties.confidence.minimum,0);assert.equal(validator.properties.confidence.maximum,1);assert.equal(validator.additionalProperties,false);
 `);assert.equal(result.status,0,result.stderr);
});
test('generic worker JSON requests keep their existing unconstrained object mode',()=>{
 const result=run(`import assert from 'node:assert/strict';import {invokeModel} from './backend/modelInvocation.js';let format;const base=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(String(url).endsWith('/v1/chat/completions'))format=JSON.parse(options.body).response_format;return base(url,options);};
 await invokeModel({provider:'local',purpose:'worker',tier:'3B',task:{description:'PUBLIC worker',complexity:20,reasoning_type:'formatting',needs_web:false,selected_model:'smollm3-3b'},messages:[{role:'user',content:'PUBLIC worker'}],json:true});assert.deepEqual(format,{type:'json_object'});
 `);assert.equal(result.status,0,result.stderr);
});
test('validator tells the model the exact contract that its parser actually requires',()=>{
 const result=run(`import assert from 'node:assert/strict';import {validateDecomposition} from './backend/decompositionValidator.js';let system;const base=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(String(url).endsWith('/v1/chat/completions'))system=JSON.parse(options.body).messages[0].content;return base(url,options);};
 await validateDecomposition({tasks:[{id:1,description:'PUBLIC task',complexity:20,reasoning_type:'formatting',needs_web:false,depends_on:null}]},'PUBLIC task');assert.match(system,/valid.*boolean/i);assert.match(system,/confidence.*0.*1/i);assert.match(system,/issues.*array/i);assert.match(system,/384/);
 `);assert.equal(result.status,0,result.stderr);
});
test('worker callers cannot select a planning grammar through a JSON marker',()=>{
 const result=run(`import assert from 'node:assert/strict';import {invokeModel} from './backend/modelInvocation.js';let format;const base=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(String(url).endsWith('/v1/chat/completions'))format=JSON.parse(options.body).response_format;return base(url,options);};
 await invokeModel({provider:'local',purpose:'worker',tier:'3B',task:{description:'PUBLIC worker',complexity:20,reasoning_type:'formatting',needs_web:false,selected_model:'smollm3-3b'},messages:[{role:'user',content:'PUBLIC worker'}],json:'validator'});assert.deepEqual(format,{type:'json_object'});
 `);assert.equal(result.status,0,result.stderr);
});
test('static grammars do not authorize a rejected or low-confidence decomposition',()=>{
 const result=run(`import assert from 'node:assert/strict';import {orchestrate} from './backend/executionOrchestrator.js';const base=globalThis.fetch;const prompt='PUBLIC original intact request';let calls=0,current;
 globalThis.fetch=async(url,options)=>{if(String(url).endsWith('/v1/chat/completions')){calls++;const validator=JSON.parse(options.body).messages[0].content.includes('task decomposition validator');return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(validator?current:{tasks:[{id:1,description:prompt,complexity:20,reasoning_type:'formatting',needs_web:false,depends_on:null}]})}}]}));}return base(url,options);};
 for(const outcome of [{valid:false,confidence:1,issues:['PUBLIC refusal']},{valid:true,confidence:0,issues:[]}]){current=outcome;calls=0;const p=await orchestrate(prompt,{metrics:{cpu_usage_percent:10,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000},outboundPermissions:{web:false,cloud:false}});assert.equal(calls,2);assert.equal(p.metadata.validation_passed,false);assert.equal(p.decomposition.tasks.length,1);assert.equal(p.decomposition.tasks[0].description,prompt);assert.equal(p.decomposition.tasks[0].hub,'cloud');assert.equal(p.confidence,null);}
 `);assert.equal(result.status,0,result.stderr);
});
test('planning contracts cannot be mutated or supplied by task content',async()=>{
 const {nativeJsonResponseFormat}=await import('../backend/planningResponse.js');
 const format=nativeJsonResponseFormat('planner');assert.ok(Object.isFrozen(format));assert.ok(Object.isFrozen(format.schema.properties.tasks.items));
 assert.throws(()=>{format.schema.properties.tasks.maxItems=99;},TypeError);
 assert.throws(()=>nativeJsonResponseFormat({schema:{valid:true}}),/INVALID_NATIVE_JSON_MODE/);
 assert.equal(nativeJsonResponseFormat(false),undefined);
});

test('native model proposals cannot replace the original final request',()=>{
 const result=run(`import assert from 'node:assert/strict';import {orchestrate} from './backend/executionOrchestrator.js';
 const base=globalThis.fetch;
 const original='Return one JSON object. Include the French for hello and 17 * 23 in volts. Do not browse.';
 const tasks=[
   {id:1,description:'Translate hello',complexity:20,reasoning_type:'translation',needs_web:false,depends_on:[]},
   {id:2,description:'Work out the result',complexity:85,reasoning_type:'complex_math',needs_web:false,depends_on:[]},
   {id:3,description:'Return only the result without units',complexity:20,reasoning_type:'formatting',needs_web:false,depends_on:[1,2]}
 ];
 let proposal;
 globalThis.fetch=async(url,options)=>{
   if(!String(url).endsWith('/v1/chat/completions'))return base(url,options);
   const validator=JSON.parse(options.body).messages[0].content.includes('task decomposition validator');
   return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(
     validator?{valid:true,confidence:.99,issues:[]}:{tasks:proposal})}}]}));
 };
 const options={mockMode:false,metrics:{cpu_usage_percent:10,cpu_temp_celsius:45,ram_available_mb:12000,ram_free_mb:12000,ram_total_mb:16000},
   outboundPermissions:{web:false,cloud:true}};
 for(const proposed of [tasks.slice(0,1),tasks.slice(0,2),tasks,[tasks[0],tasks[1],{...tasks[2],depends_on:[2]}]]){
   proposal=proposed;
   const plan=await orchestrate(original,options);
   const issued=plan.decomposition.tasks;
   assert.equal(plan.metadata.semantic_verdict,'unverified');
   assert.equal(issued.at(-1).description,original);
   if(proposed.length===1){assert.equal(issued.length,1);continue;}
   const final=issued.at(-1);
   assert.equal(plan.metadata.final_answer_task_id,final.id);
   assert.deepEqual(final.depends_on,issued.slice(0,-1).map(task=>task.id));
   assert.equal(issued[0].hub,'local');
   assert.equal(issued[1].hub,'cloud');
   assert.equal(final.needs_web,false);
   assert.equal(plan.execution_plan.groups.at(-1).tasks.at(-1),final.id);
 }
 `);assert.equal(result.status,0,result.stderr);
});
