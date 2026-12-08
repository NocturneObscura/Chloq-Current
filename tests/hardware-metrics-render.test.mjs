import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('unavailable live RAM clears an earlier gauge without inventing a percentage', () => {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {style: {}, addEventListener() {}});
    return elements.get(id);
  };
  const context = vm.createContext({
    document: {getElementById: element, querySelector: () => null},
    window: {addEventListener() {}},
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  vm.runInContext('updateMetricsUI({ram_free_mb: 250, ram_total_mb: 1000})', context);
  assert.equal(element('ram-bar').style.width, '75%');
  assert.equal(element('ram-val').textContent, '75%');

  vm.runInContext(`updateMetricsUI({ram_free_mb: null, ram_available_mb: null,
    ram_total_mb: null, ram_used_percent: null,
    metric_sources: {memory: {status: 'unavailable'}}})`, context);
  assert.equal(element('ram-val').textContent, '—');
  assert.equal(element('ram-bar').style.width, '0%');
  assert.match(element('ram-source').textContent, /^UNAVAILABLE/);
  assert.match(element('ram-subtext').textContent, /Available: — \/ —/);

  vm.runInContext('updateMetricsUI({ram_available_mb: 0, ram_total_mb: 1000, ram_used_percent: 100})', context);
  assert.equal(element('ram-bar').style.width, '100%');
});

test('absolute host, effective and device figures do not disappear behind percentages', () => {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {style: {}, addEventListener() {}});
    return elements.get(id);
  };
  const context = vm.createContext({
    document: {getElementById: element, querySelector: () => null},
    window: {addEventListener() {}},
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  vm.runInContext(`updateMetricsUI({platform:'win32',architecture:'arm64',cpu_logical_cores:12,cpu_parallelism:8,
    ram_available_mb:3072,ram_total_mb:8192,host_ram_total_mb:32768,host_ram_available_mb:16384,
    memory_constraints:{limitMb:8192},load_average_1m:null,swap_used_mb:0,swap_total_mb:0,disk_free_gb:40,disk_total_gb:80,
    windows_thermal_zone_celsius:41.3})`, context);
  assert.match(element('ram-subtext').textContent,/5120 MiB occupied/);
  assert.match(element('host-ram-val').textContent,/16384 MiB \/ 32768 MiB/);
  assert.match(element('memory-limit-val').textContent,/8192 MiB/);
  assert.match(element('device-cpu-val').textContent,/arm64.*12 logical.*8 available/);
  assert.equal(element('load-val').textContent,'—');
  assert.equal(element('swap-val').textContent,'0 MiB / 0 MiB');
  assert.equal(element('disk-val').textContent,'40 GiB / 80 GiB');
  assert.equal(element('temp-val').textContent,'—');
  assert.equal(element('thermal-zone-val').textContent,'41.3°C (not CPU)');
  vm.runInContext(`updateMetricsUI({host_ram_available_mb:16384,host_ram_total_mb:32768,
    metric_sources:{memory:{status:'unavailable'}}})`, context);
  assert.equal(element('ram-val').textContent,'—');
  assert.match(element('host-ram-val').textContent,/16384 MiB \/ 32768 MiB/);
  assert.equal(element('thermal-zone-val').textContent,'—');
});

test('a late live request cannot overwrite an active sandbox fixture', async () => {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {style: {}, addEventListener() {}});
    return elements.get(id);
  };
  let resolve;
  const response = new Promise(done => { resolve = done; });
  const context = vm.createContext({
    document: {getElementById: element, querySelector: () => null},
    window: {addEventListener() {}},
    AbortController, setTimeout, clearTimeout,
    fetch: () => response
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url), 'utf8'), context);
  const pending = vm.runInContext('fetchMetrics()', context);
  vm.runInContext(`isSandboxMode=true; metricMode++;
     updateMetricsUI({simulated:true,ram_available_mb:4096,ram_total_mb:8192,cpu_usage_percent:15})`, context);
  resolve({ok:true,json:async()=>({cpu_usage_percent:99,ram_available_mb:65536,ram_total_mb:65536})});
  await pending;
  assert.equal(element('cpu-val').textContent,'15%');
  assert.match(element('ram-source').textContent,/^SIMULATED/);
  assert.match(element('system-status-indicator').textContent,/not this device/);
  assert.equal(element('host-ram-val').textContent,'— / —');
});

test('an old sandbox route cannot reopen the monitor after returning to Live', async () => {
  const elements = new Map();
  const result = {};
  const element = id => {
    if (!elements.has(id)) elements.set(id, {style: {}, addEventListener(){}, value:'fixture'});
    return elements.get(id);
  };
  let complete, entered;
  const whenJsonStarts=()=>new Promise(ready=>{entered=ready;});
  const jsonStarted=whenJsonStarts();
  const context = vm.createContext({
    document:{getElementById:element,querySelector:()=>null}, window:{addEventListener(){}},
    AbortController, result,
    fetch:()=>Promise.resolve({ok:true,json:()=>new Promise(done=>{complete=done;entered();})})
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js', import.meta.url),'utf8'),context);
  vm.runInContext(`result.renders=0; renderDistributionUI=()=>{result.renders++;}; writeStreamLog=()=>{};
    isSandboxMode=true; streamingMonitor.style.display='none';`,context);
  const older=vm.runInContext('runSandboxScenario()',context);
  await jsonStarted;
  vm.runInContext('isSandboxMode=false; metricMode++;',context);
  complete({metadata:{algorithm_used:'fixture'},vector:{},ratio:{},decomposition:{tasks:[]}});
  await older;
  assert.equal(result.renders,0);
  assert.equal(element('streaming-monitor').style.display,'none');

  const newJson=whenJsonStarts();
  const current=vm.runInContext('isSandboxMode=true; metricMode++; runSandboxScenario()',context);
  await newJson;
  complete({metadata:{algorithm_used:'fixture'},vector:{},ratio:{},decomposition:{tasks:[]}});
  await current;
  assert.equal(result.renders,1);
  assert.equal(element('streaming-monitor').style.display,'block');
});

test('one bounded live request owns the dashboard, and a mode change cancels it', async()=>{
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{style:{},addEventListener(){}});
    return elements.get(id);
  };
  const attempts=[];
  const context=vm.createContext({
    document:{getElementById:element,querySelector:()=>null},window:{addEventListener(){}},
    AbortController,setTimeout,clearTimeout,
    fetch:(_,{signal}={})=>new Promise(resolve=>attempts.push({signal,resolve}))
  });
  vm.runInContext(fs.readFileSync(new URL('../frontend/app.js',import.meta.url),'utf8'),context);
  const old=vm.runInContext('fetchMetrics()',context);
  const duplicate=vm.runInContext('fetchMetrics()',context);
  assert.equal(attempts.length,1);
  await duplicate;
  assert.equal(attempts[0].signal.aborted,false);
  vm.runInContext('isSandboxMode=true; metricMode++; cancelMetricsPoll(); isSandboxMode=false; metricMode++;',context);
  assert.equal(attempts[0].signal.aborted,true);
  const newer=vm.runInContext('fetchMetrics()',context);
  attempts[0].resolve({ok:true,json:async()=>({cpu_usage_percent:99})});
  await old;
  assert.notEqual(element('cpu-val').textContent,'99%');
  await vm.runInContext('fetchMetrics()',context);
  assert.equal(attempts.length,2);
  attempts[1].resolve({ok:true,json:async()=>({cpu_usage_percent:14})});
  await newer;
  assert.equal(element('cpu-val').textContent,'14%');
});
