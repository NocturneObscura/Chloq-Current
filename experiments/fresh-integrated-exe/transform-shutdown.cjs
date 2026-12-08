const {createHash}=require('node:crypto');
const digest=b=>createHash('sha256').update(b).digest('hex');

function instrumentWindowsShellShutdown(original, expectedSha) {
  if(!Buffer.isBuffer(original)||digest(original)!==expectedSha)throw Error('SHUTDOWN_DIAG_SOURCE_MISMATCH');
  let s=original.toString('utf8');
  const exact=(a,b)=>{
    if(s.split(a).length!==2)throw Error('SHUTDOWN_DIAG_ANCHOR_MISMATCH');
    s=s.replace(a,()=>b);
  };
  exact("  if (req.method === 'GET' && req.url === '/api/metrics') {\n    try {",`  if (req.method === 'GET' && req.url === '/api/metrics') {
    const tracked=shutdownDiagnostic&&req.headers['x-chloq-fixture-active-metrics']==='1';
    if(tracked){
      trackedMetrics++;
      process.stdout.write('{"event":"private_shell_metrics_entered"}\\n');
    }
    try {`);
  exact("      res.end(JSON.stringify({ error: err.message }));\n    }\n    return;\n  }\n\n  // Model files,",`      res.end(JSON.stringify({ error: err.message }));
    } finally {
      if(tracked)trackedMetrics--;
    }
    return;
  }

  // Model files,`);
  exact('let shuttingDown=false;', `const shutdownDiagnostic=process.platform==='win32'&&process.env.CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL==='1';
let trackedMetrics=0;
const shutdownPhase=(phase,outcome)=>{
  if(!shutdownDiagnostic)return;
  try{
    const fields={TCPServerWrap:0,TCPSocketWrap:0,PipeWrap:0,TTYWrap:0,Timeout:0,Immediate:0,FSReqCallback:0,FSEventWrap:0,Other:0};
    for(const kind of process.getActiveResourcesInfo()){
      fields[Object.hasOwn(fields,kind)?kind:'Other']++;
    }
    console.error(JSON.stringify({event:'private_shell_shutdown_phase',phase,outcome,activeMetrics:trackedMetrics,active:fields}));
  }catch{}
};
let shuttingDown=false;`);
  exact('  interactions.close();\n  const memoryCleanup=memorySnapshots.close().then(()=>true,()=>false);\n  const closed=new Promise(resolve=>server.close(resolve));\n  server.closeIdleConnections?.();',`  shutdownPhase('app-handler-entered');
  if(shutdownDiagnostic)setTimeout(()=>shutdownPhase('still-alive-at-2s'),2000).unref();
  interactions.close();
  shutdownPhase('interactions-closed');
  const memoryCleanup=memorySnapshots.close().then(
    ()=>{shutdownPhase('memory-finished','closed');return true;},
    ()=>{shutdownPhase('memory-finished','failed');return false;});
  const closed=new Promise(resolve=>server.close(error=>{
    shutdownPhase('http-callback',error?'error':'closed');
    resolve(error);
  }));
  shutdownPhase('http-close-submitted');
  server.closeIdleConnections?.();
  shutdownPhase('http-idle-close-requested');`);
  exact('    await shutdownLocalRuntime();await closed;',`    shutdownPhase('runtime-idle-started');
    await shutdownLocalRuntime();
    shutdownPhase('runtime-idle-finished');
    await closed;`);
  exact('    process.exitCode=memoryClean?0:1;',`    process.exitCode=memoryClean?0:1;
    shutdownPhase('exit-code-set',memoryClean?'clean':'memory-failed');`);
  exact("    console.error('[CHLOQ] SHUTDOWN_CLEANUP_INCOMPLETE');",`    shutdownPhase('runtime-cleanup-failed');
    console.error('[CHLOQ] SHUTDOWN_CLEANUP_INCOMPLETE');`);
  return Buffer.from(s);
}
module.exports={instrumentWindowsShellShutdown,digest};
if(require.main===module){
  const fs=require('node:fs');
  const [source,target,sha]=process.argv.slice(2);
  if(!source||!target||!sha)throw Error('usage: node transform-shutdown.cjs SOURCE TARGET SHA256');
  fs.writeFileSync(target,instrumentWindowsShellShutdown(fs.readFileSync(source),sha),{flag:'wx'});
}
