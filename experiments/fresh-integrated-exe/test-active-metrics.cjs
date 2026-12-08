const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {instrumentWindowsShellShutdown,digest}=require('./transform-shutdown.cjs');
const input=fs.readFileSync(process.argv[2]||process.env.CHLOQ_PINNED_SERVER);
const src=instrumentWindowsShellShutdown(input,digest(input)).toString();
const branch=src.slice(src.indexOf("  if (req.method === 'GET' && req.url === '/api/metrics')"),src.indexOf('  // Model files, download state, runtime configuration, and active reservations.'));
const handler=src.slice(src.indexOf('const shutdownDiagnostic='),src.indexOf("process.on('SIGTERM',shutdown)"));
function fixture({optIn='1',marker='1'}={}) {
  const stdout=[],stderr=[], statuses=[], headers=[];
  let fulfill;
  const wait=new Promise(r=>{fulfill=r});
  const proc={platform:'win32',env:{CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:optIn},getActiveResourcesInfo:()=>[],stdout:{write:x=>stdout.push(JSON.parse(x))}};
  const context=vm.createContext({process:proc,console:{error:x=>stderr.push(JSON.parse(x))},
    getSystemMetrics:()=>wait,interactions:{close(){}},memorySnapshots:{async close(){}},
    server:{close(cb){cb();},closeIdleConnections(){}},shutdownLocalRuntime:async()=>{},
    setTimeout:()=>({unref(){}})});
  vm.runInContext([handler,'globalThis.stop=shutdown;','globalThis.request=async (req,res)=>{'+branch+'};'].join(String.fromCharCode(10)),context);
  const call=context.request({method:'GET',url:'/api/metrics',headers:{'x-chloq-fixture-active-metrics':marker}},
    {writeHead:status=>statuses.push(status),setHeader:(name,value)=>headers.push([name,value]),end(){}});
  return {stdout,stderr,statuses,headers,call,fulfill,stop:context.stop,active:()=>vm.runInContext('trackedMetrics',context)};
}
test('real transformed metrics branch increment is visible to Stop before completion',async()=>{
  const f=fixture();
  assert.deepEqual(f.stdout,[{event:'private_shell_metrics_entered'}]);
  assert.equal(f.active(),1);assert.deepEqual(f.statuses,[]);
  const stop=f.stop();
  assert.equal(f.stderr.find(x=>x.phase==='app-handler-entered').activeMetrics,1);
  f.fulfill({platform:'win32'});
  await f.call;await stop;
  assert.deepEqual(f.statuses,[200]);assert.deepEqual(f.headers,[['Connection','close']]);assert.equal(f.active(),0);
});
test('normal request and non-opt-in fixture cannot generate an entry marker',async()=>{
  for (const f of [fixture({optIn:'0'}),fixture({marker:'0'})]) {
    assert.equal(f.active(),0);assert.deepEqual(f.stdout,[]);
    f.fulfill({platform:'win32'});await f.call;
  }
});
test('wrong source digest rejects before producing source',()=>assert.throws(()=>instrumentWindowsShellShutdown(input,'0'.repeat(64)),/SOURCE_MISMATCH/));
