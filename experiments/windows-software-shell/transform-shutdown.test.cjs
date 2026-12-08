const {test}=require('node:test');
const a=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {instrumentWindowsShellShutdown,digest}=require('./transform-shutdown.cjs');
const original=readFileSync(process.env.CHLOQ_PHASE_ORIGINAL);
const hash='9e042c7d0738fd6a9fe3b3e1b2d699fc092ee5c609c9d5896712c77b4749cfa9';
const transformed=instrumentWindowsShellShutdown(original,hash);
const code=transformed.toString().split('const shutdownDiagnostic=')[1].split("process.on('SIGTERM'")[0];
const snippet='const shutdownDiagnostic='+code+'\nglobalThis.run=shutdown;';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function runtime({platform='win32',enabled='1',memoryFails=false,runtimeFails=false}={}){
  const rows=[]; let close, watchdog, interval=0, idle=0, observedClose=0;
  const proc={platform,env:{CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:enabled},getActiveResourcesInfo:()=>['TCPSocketWrap','unlisted-path-or-label']};
  const ctx={process:proc,console:{error(message){rows.push(message);}},
    interactions:{close(){}},
    memorySnapshots:{async close(){if(memoryFails)throw Error('fixture');}},
    server:{close(cb){close=cb;observedClose++;},closeIdleConnections(){idle++;}},
    shutdownLocalRuntime:async()=>{if(runtimeFails)throw Error('fixture');},
    setTimeout(fn,ms){a.equal(ms,2000);watchdog=fn;return {unref(){}};},
    setInterval(){interval++;},
  };
  runInNewContext(snippet,ctx);
  return {proc,rows,session:ctx.run(),close:()=>close(),fire:()=>watchdog?.(),stats:()=>[observedClose,idle,interval],
    events:()=>rows.filter(x=>x[0]==='{').map(JSON.parse)};
}
test('hash and unique source anchors fail closed',()=>{
  a.throws(()=>instrumentWindowsShellShutdown(Buffer.concat([original,Buffer.from(' ')]),hash),/SOURCE_MISMATCH/);
  const edited=Buffer.from(original.toString().replace('let shuttingDown=false;','let shuttingDownAgain=false;'));
  a.throws(()=>instrumentWindowsShellShutdown(edited,digest(edited)),/ANCHOR_MISMATCH/);
  a.equal(digest(transformed),'e7f7065a0843c157983ded078db3935e4e88f8f71fab15a7326468335ed0ba90');
});
test('waiting on HTTP is visible without issuing exit, and labels never expose arbitrary strings',async()=>{
  const r=runtime();
  await settle();r.fire();
  const events=r.events();
  a.ok(events.some(e=>e.phase==='runtime-idle-finished'));
  a.ok(events.some(e=>e.phase==='memory-finished'&&e.outcome==='closed'));
  a.ok(events.some(e=>e.phase==='still-alive-at-2s'&&e.active.TCPSocketWrap===1&&e.active.Other===1));
  a.equal(events.some(e=>e.phase==='http-callback'),false);
  a.equal(r.rows.join('').includes('unlisted-path-or-label'),false);
  a.equal(r.proc.exitCode,undefined);
  r.close();await r.session;
  a.equal(r.proc.exitCode,0);
  a.deepEqual(r.stats(),[1,1,0]);
});
test('cleanup errors keep original non-success behavior',async()=>{
  const pending=runtime({runtimeFails:true});
  await pending.session;
  a.equal(pending.proc.exitCode,undefined);
  a.deepEqual(pending.stats(),[1,1,1]);
  a.ok(pending.rows.includes('[CHLOQ] SHUTDOWN_CLEANUP_INCOMPLETE'));
  const memory=runtime({memoryFails:true});
  memory.close();await memory.session;
  a.equal(memory.proc.exitCode,1);
});
test('non-Windows or non-opted-in process emits no diagnostic events',async()=>{
  for(const options of [{platform:'linux'},{enabled:'0'}]){
    const r=runtime(options);
    r.close();await r.session;
    a.deepEqual(r.events(),[]);
  }
});
