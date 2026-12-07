// Additional regression fixture; primary frozen timing scripts remain unchanged.
import './shared-budget-mocks.mjs';
import fs from 'node:fs';
import os from 'node:os';

// Keep the native context-probe arm on a deterministically idle fixture CPU.
let idle=0;
os.cpus=()=>[{times:{user:0,nice:0,sys:0,idle:idle+=10,irq:0}}];

const file=process.env.CHLOQ_KEYSTORE_DIR+'/budget-clock',read=fs.readFileSync,base=globalThis.fetch;
const state=()=>{try{return read.call(fs,file,'utf8').trim();}catch{return '0';}};
fs.readFileSync=function(name,...args){if(String(name)==='/proc/uptime')return `100.${state().replace('-template','')} 0.00`;return read.call(this,name,...args);};
globalThis.fetch=async(url,options)=>{
 const value=await base(url,options);
 if((String(url).endsWith('/props')&&state()==='400')||(String(url).endsWith('/apply-template')&&state()==='400-template'))fs.writeFileSync(file,'700');
 return value;
};

// Privacy TTL uses its existing wall clock; interaction authority does not.
const wall=Date.now;Date.now=()=>{let offset=0;try{offset=Number(read.call(fs,process.env.CHLOQ_KEYSTORE_DIR+'/privacy-wall','utf8'));}catch{}return wall()+offset;};
