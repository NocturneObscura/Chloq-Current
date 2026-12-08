import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
function fixture(chips,run,zones=[]){
 const list=fs.readdirSync,read=fs.readFileSync,root='/sys/class/hwmon';
 try{
  fs.readdirSync=function(file,...args){if(String(file)==='/sys/class/thermal')return zones.map((_,i)=>'thermal_zone'+i);if(String(file)===root)return chips.map((_,i)=>'sensor'+i);const match=String(file).match(/\/sensor(\d+)$/);if(match&&chips[+match[1]].enumerationFailure)throw Error('synthetic sensor unavailable');if(match)return chips[+match[1]].values.map((_,i)=>`temp${i+1}_input`);return list.call(this,file,...args);};
  fs.readFileSync=function(file,...args){const zone=String(file).match(/^\/sys\/class\/thermal\/thermal_zone(\d+)\/(type|temp)$/);if(zone){const value=zones[+zone[1]][zone[2]];if(value===null)throw Error('synthetic zone read failure');return String(value);}const match=String(file).match(/\/sensor(\d+)\/(name|temp(\d+)_(input|label))$/);if(match){const chip=chips[+match[1]];if(match[2]==='name'&&chip.name===null)throw Error('synthetic hwmon read failure');return match[2]==='name'?chip.name:match[4]==='label'?`CPU sample ${match[3]}`:String(chip.values[+match[3]-1]);}return read.call(this,file,...args);};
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

test('kernel Intel CPU-package zone is measured even without CPU hwmon',()=>{
 fixture([{name:'nvme',values:[43000]}],()=>{
  const t=linuxCpuTemperature();
  assert.deepEqual(t,{value:72,chip:'x86_pkg_temp',label:'CPU package',file:'/sys/class/thermal/thermal_zone1/temp'});
 },[{type:'acpitz',temp:99000},{type:'x86_pkg_temp',temp:72000}]);
});

test('a hotter or unreadable confirmed CPU-package zone cannot be masked by a cooler hwmon reading',()=>{
 const chips=[{name:'coretemp',values:[58000]}];
 fixture(chips,()=>assert.equal(linuxCpuTemperature()?.value,91),[{type:'x86_pkg_temp',temp:91000}]);
 fixture(chips,()=>assert.equal(linuxCpuTemperature(),null),[{type:'x86_pkg_temp',temp:'unavailable'}]);
 fixture([],()=>assert.equal(linuxCpuTemperature(),null),[{type:'acpitz',temp:32000}]);
});

test('a listed sensor with unreadable identity prevents a partial safe-temperature claim',()=>{
 const good={name:'coretemp',values:[57000]};
 fixture([good],()=>assert.equal(linuxCpuTemperature(),null),[{type:null,temp:99000}]);
 fixture([good,{name:null,values:[99000]}],()=>assert.equal(linuxCpuTemperature(),null));
});
