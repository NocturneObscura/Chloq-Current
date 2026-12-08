import {installRegularModelStats} from './fixtures/regular-model-stats.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getModelRegistry,selectAvailableModel} from '../backend/modelRegistry.js';
import {resolveModelAssets} from '../backend/modelAssets.js';
import {processIdentity} from '../backend/processIdentity.js';
import {orchestrate} from '../backend/executionOrchestrator.js';
const root=fileURLToPath(new URL('..',import.meta.url)),registry=getModelRegistry();
const runtime=resolveModelAssets({projectRoot:root,registry}).runtimePath;
const paths=new Map(Object.entries(registry.tiers).flatMap(([tier,m])=>[m.path,...(m.companionPaths??[])].map(p=>[path.resolve(root,p),tier])));
const metrics={ram_total_mb:16000,ram_available_mb:12000,cpu_temp_celsius:45,cpu_usage_percent:0};
const task={description:'PUBLIC selection fixture',reasoning_type:'simple_code',complexity:60,needs_web:false};
const cases=[
 ['7B missing only3B ready',{},['3B'],{},null],
 ['8B missing only7B ready',{reasoning_type:'complex_reasoning',complexity:75},['7B'],{},null],
 ['4B missing only3B ready',{reasoning_type:'general',complexity:45},['3B'],{},null],
 ['9B no opt-in cannot remap8B',{reasoning_type:'complex_reasoning',complexity:95},['8B'],{},null],
 ['9B opted in but missing',{reasoning_type:'complex_reasoning',complexity:95},['8B'],{allow9B:true},null],
 ['7B too large although3B fits',{},['7B','3B'],{available:5000},null],
 ['wrong resident3B cannot satisfy7B',{},['3B'],{resident:'3B',available:2000},null],
 ['intended7B ready',{},['7B','3B'],{},'7B'],
 ['nonmicro matching pin preserved',{selected_model:'qwen2.5-7b-instruct'},['7B'],{},'7B'],
 ['nonmicro mismatched pin cannot be ignored',{selected_model:'smollm3-3b'},['7B'],{},null],
 ['opted-in ready9B allowed',{reasoning_type:'complex_reasoning',complexity:95},['9B'],{allow9B:true},'9B'],
 ['matched warm7B uses task budget',{},['7B'],{resident:'7B',available:1750},'7B'],
 ['matched PID/model wrong executable cannot receive warm credit',{},['7B'],{resident:'7B',available:1750,wrongExecutable:true},null],
 ['swap is not7B capacity',{},['7B'],{available:2800,swap:99999},null],
 ['legacy unpinnedmicro may use3B',{reasoning_type:'simple_qa',complexity:20},['3B'],{},'3B'],
 ['pinnedmicro cannot become3B',{reasoning_type:'simple_qa',complexity:20,selected_model:'llama-3.2-1b-instruct'},['3B'],{},null],
 ['micro preferred1B ready',{reasoning_type:'simple_qa',complexity:20},['1B','3B'],{},'1B'],
 ['private unknown default stays3B',{reasoning_type:'unknown',complexity:null},['3B'],{},'3B'],
 ['unknown temperature refuses',{},['7B','3B'],{temperature:null},null]
];
for(const [name,override,ready,options,want] of cases)test(`automatic model identity: ${name}`,async context=>{
  const read=fs.readFileSync,exists=fs.existsSync,stat=fs.statSync,realpath=fs.realpathSync,identity=processIdentity(process.pid);
  const resident=options.resident;
  fs.realpathSync=function(file,...args){
    if(String(file)===runtime)return '/public/fixture-runtime';
    if(resident&&String(file)===`/proc/${process.pid}/exe`)return options.wrongExecutable?'/public/other-runtime':'/public/fixture-runtime';
    return realpath.call(this,file,...args);
  };
  fs.existsSync=function(file){return paths.has(String(file))?ready.includes(paths.get(String(file))):exists.call(this,file);};
  fs.statSync=function(file,...args){return paths.has(String(file))?{size:2000000000}:stat.call(this,file,...args);};
  const restoreModelStats=installRegularModelStats({paths,available:tier=>ready.includes(tier)});
  fs.readFileSync=function(file,...args){
    const name=String(file);
    if(name.endsWith('/logs/llama-server.pid')){if(!resident)throw Object.assign(Error('No synthetic resident'),{code:'ENOENT'});return String(process.pid);}
    if(name.endsWith('/logs/llama-server.pid.identity'))return JSON.stringify(identity);
    if(resident&&name===`/proc/${process.pid}/cmdline`)return ['llama','serve','--model',path.resolve(root,registry.tiers[resident].path)].join('\0');
    return read.call(this,file,...args);
  };
  try{
    const observed=selectAvailableModel({...task,...override},{...metrics,
      ram_available_mb:options.available??metrics.ram_available_mb,swap_free_mb:options.swap??0,
      cpu_temp_celsius:Object.hasOwn(options,'temperature')?options.temperature:45},options);
    context.diagnostic(JSON.stringify({fixture:name,want,preferred:observed.preferredTier,selected:observed.selectedTier,
      model:observed.model?.id??null,policyException:observed.policyException??null,scope:'synthetic inventory, production selector, no inference'}));
    assert.equal(observed.selectedTier,want);
    if(name==='legacy unpinnedmicro may use3B'){
      assert.equal(observed.policyException,'legacy_unpinned_micro_to_3b_unqualified');
      const plan=await orchestrate('What is a noun?',{mockMode:true,metrics});
      assert.equal(plan.decomposition.tasks[0].selected_model,'smollm3-3b');
      assert.match(plan.decomposition.tasks[0].routing_note,/1B.*3B.*unverified/);
    }
    if(name==='9B no opt-in cannot remap8B')assert.equal(observed.preferredTier,'9B');
  }finally{restoreModelStats();fs.readFileSync=read;fs.existsSync=exists;fs.statSync=stat;fs.realpathSync=realpath;}
});
