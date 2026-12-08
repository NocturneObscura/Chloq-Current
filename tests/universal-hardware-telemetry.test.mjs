import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import {getSystemMetrics,linuxCpuTemperature,windowsHardwareReadings,calculateHardwareCapacity} from '../backend/hardwareVector.js';
import {hardwareAdmission} from '../backend/admission.js';

const sample = (t,b,s) => windowsHardwareReadings(t,b,s,'2026-12-08T06:00:00.000Z');
test('generic Windows ACPI temperatures cannot authorize local inference', () => {
  const reading=sample('3132','70','3');
  assert.equal(reading.cpu_temp_celsius,null);
  assert.equal(reading.windows_thermal_zone_celsius,40.1);
  assert.equal(reading.sources.cpu_temperature.status,'unavailable');
  assert.equal(reading.sources.windows_thermal_zone.status,'measured');
  assert.equal(hardwareAdmission({...reading,ram_available_mb:12000}).admitted,false);
  assert.equal(reading.is_plugged_in,null);
});
test('unknown Windows sensors stay unavailable; discharging and zero-charge stay real', () => {
  const invalid=sample('90000','101','0');
  assert.equal(invalid.windows_thermal_zone_celsius,null);
  assert.equal(invalid.battery_percent,null);
  assert.equal(invalid.is_plugged_in,null);
  for(const source of Object.values(invalid.sources))assert.equal(source.status,'unavailable');
  const empty=sample(null,'0','1');
  assert.equal(empty.battery_percent,0);
  assert.equal(empty.is_plugged_in,false);
  assert.equal(sample(null,'100','2').is_plugged_in,true);
});
test('live telemetry includes raw CPU counters, parallelism and coherent absolute storage figures', async () => {
  const m=await getSystemMetrics();
  assert.equal(m.architecture,process.arch);
  assert.equal(m.cpu_parallelism,os.availableParallelism());
  if(m.cpu_usage_percent!==null) {
    assert.ok(m.cpu_sample.total_ms>0 && m.cpu_sample.busy_ms>=0 && m.cpu_sample.busy_ms<=m.cpu_sample.total_ms);
    assert.ok(Math.abs(m.cpu_usage_percent-100*m.cpu_sample.busy_ms/m.cpu_sample.total_ms)<=0.05+Number.EPSILON);
  }
  if(m.ram_available_mb!==null)assert.equal(m.ram_occupied_mb,m.ram_total_mb-m.ram_available_mb);
  if(m.disk_free_gb!==null)assert.ok(m.disk_free_gb>=0 && m.disk_free_gb<=m.disk_total_gb);
});

test('Linux CPU thermal provenance recognizes Intel and AMD without treating GPU or ACPI as CPU', {skip:process.platform!=='linux'}, () => {
  const root='/sys/class/hwmon';
  const fixture={
    intel:['coretemp','53000'], amd:['k10temp','45000'],
    legacyAmd:['k8temp','57000'], generic:['acpitz','79000'], gpu:['amdgpu','86000']
  };
  const {readFileSync, readdirSync}=fs;
  let entries=Object.keys(fixture);
  fs.readdirSync=dir=>dir===root ? entries : ['temp1_input','temp1_label'];
  fs.readFileSync=file=>{
    const [,id,name]=file.slice(root.length).split('/');
    if(!fixture[id])throw new Error('missing fixture');
    return {name:fixture[id][0],temp1_input:fixture[id][1],temp1_label:'CPU'}[name];
  };
  try {
    assert.equal(linuxCpuTemperature()?.chip,'k8temp');
    entries=['intel','amd','generic','gpu'];
    assert.equal(linuxCpuTemperature()?.chip,'coretemp');
    entries=['amd','generic','gpu'];
    assert.equal(linuxCpuTemperature()?.chip,'k10temp');
    entries=['generic','gpu'];
    assert.equal(linuxCpuTemperature(),null);
  } finally {fs.readFileSync=readFileSync;fs.readdirSync=readdirSync;}
});

test('admission and headroom reject contradictory physical observations', () => {
  const good={cpu_temp_celsius:50,ram_available_mb:5000,ram_total_mb:8000,cpu_usage_percent:20};
  assert.equal(hardwareAdmission(good).admitted,true);
  for(const bad of [
    {cpu_temp_celsius:0},{cpu_temp_celsius:-1},{cpu_temp_celsius:150},
    {ram_total_mb:4000},{ram_total_mb:null},{ram_available_mb:null,ram_free_mb:5000},
    {metric_sources:{memory:{status:'unavailable'}}},{metric_sources:{cpu_temperature:{status:'unavailable'}}}
  ]){
    assert.equal(hardwareAdmission({...good,...bad}).admitted,false,JSON.stringify(bad));
    assert.equal(calculateHardwareCapacity({...good,...bad}).score,0,JSON.stringify(bad));
  }
  assert.equal(hardwareAdmission({...good,cpu_temp_celsius:85}).admitted,false);
});
