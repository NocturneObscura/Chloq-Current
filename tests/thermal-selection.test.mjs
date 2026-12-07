import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
function fixture(chips,run){
 const list=fs.readdirSync,read=fs.readFileSync,root='/sys/class/hwmon';
 try{
  fs.readdirSync=function(file,...args){if(String(file)===root)return chips.map((_,i)=>'sensor'+i);const match=String(file).match(/\/sensor(\d+)$/);if(match&&chips[+match[1]].enumerationFailure)throw Error('synthetic sensor unavailable');if(match)return chips[+match[1]].values.map((_,i)=>`temp${i+1}_input`);return list.call(this,file,...args);};
  fs.readFileSync=function(file,...args){const match=String(file).match(/\/sensor(\d+)\/(name|temp(\d+)_(input|label))$/);if(match){const chip=chips[+match[1]];return match[2]==='name'?chip.name:match[4]==='label'?`CPU sample ${match[3]}`:String(chip.values[+match[3]-1]);}return read.call(this,file,...args);};
  run();
 }finally{fs.readdirSync=list;fs.readFileSync=read;}
}
test('hottest CPU reading wins regardless of enumeration or CPU chip priority',()=>{
 for(const chips of [[{name:'k10temp',values:[72000,91000]}],[{name:'k10temp',values:[91000,72000]}],[{name:'k10temp',values:[72000]},{name:'coretemp',values:[91000]}]])fixture(chips,()=>{const t=linuxCpuTemperature();assert.equal(t.value,91);assert.match(t.file,/temp\d+_input$/);assert.ok(t.label);});
});
test('GPU and generic ACPI sensors cannot establish CPU thermal safety',()=>{
 fixture([{name:'amdgpu',values:[43000]},{name:'acpitz',values:[44000]}],()=>assert.equal(linuxCpuTemperature(),null));
 fixture([{name:'amdgpu',values:[99000]},{name:'coretemp',values:[85000]}],()=>assert.equal(linuxCpuTemperature().value,85));
 fixture([{name:'k10temp',values:['invalid',0,-1,150000]}],()=>assert.equal(linuxCpuTemperature(),null));
});

test('a cooler valid sample cannot hide unreadable CPU sensors or incomplete enumeration',()=>{
 fixture([{name:'k10temp',values:[72000,'invalid']}],()=>assert.equal(linuxCpuTemperature(),null));
 fixture([{name:'k10temp',values:[72000]},{name:'coretemp',values:[91000],enumerationFailure:true}],()=>assert.equal(linuxCpuTemperature(),null));
});
