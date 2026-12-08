'use strict';
const fs=require('node:fs'), p=require('node:path'), os=require('node:os'), sea=require('node:sea');
const {createHash}=require('node:crypto'), {pathToFileURL}=require('node:url');
const manifestHash='8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5';
const readinessHash='cbe262c6654cc5a52fdc672a479babe36c129f237769a30155bf192217fc28ec';
const licenseHash='ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9';
const baseRevision='15a541fef11bd52953f9a10e61a21910b41b2db6';
const readinessCommit='fb3ed5204e6d1bb420dd71b9b591e06696b77a37';
const sha=b=>createHash('sha256').update(b).digest('hex');
const requireTrue=(v,code)=>{ if(!v)throw Object.assign(Error(),{code}); };
const asset=name=>Buffer.from(sea.getAsset(name));
const exact=(b,hash,code)=>{requireTrue(sha(b)===hash,code);return b;};
function verifiedAssets(read,readiness,notice,instrumented,softwareHardware) {
  exact(notice,licenseHash,'SHELL_LICENSE_MISMATCH');
  exact(readiness,readinessHash,'SHELL_READINESS_MISMATCH');
  const manifest=JSON.parse(exact(read('release-manifest.json'),manifestHash,'SHELL_MANIFEST_MISMATCH'));
  requireTrue(manifest.sourceRevision===baseRevision&&manifest.files.length===112&&manifest.totalBytes===750642,'SHELL_MANIFEST_MISMATCH');
  const files=new Map();
  for(const f of manifest.files) {
    requireTrue(/^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(f.path)&&!f.path.split('/').some(x=>x==='.'||x==='..')&&!files.has(f.path),'SHELL_PATH_INVALID');
    const b=read(f.path);
    requireTrue(b.length===f.bytes&&sha(b)===f.sha256,'SHELL_PAYLOAD_MISMATCH');
    files.set(f.path,b);
  }
  // Exact existing opt-in readiness implementation; no runtime/admission changes.
  files.set('backend/readinessReport.js',readiness);
  files.set('backend/server.js',exact(instrumented,
    'e7f7065a0843c157983ded078db3935e4e88f8f71fab15a7326468335ed0ba90','SHELL_PHASE_PROBE_MISMATCH'));
  files.set('backend/hardwareVector.js',exact(softwareHardware,
    'ea9616a3b26791dc9ed407f98c9006838e4b866897d8f4a511c2c0eae2c31e20','SHELL_SOFTWARE_HARDWARE_MISMATCH'));
  const config=JSON.parse(files.get('backend/config.json'));
  config.webSearch.enabled=false;
  config.outbound={cloud:false};
  files.set('backend/config.json',Buffer.from(JSON.stringify(config,null,2)+'\n'));
  return files;
}
function safeParent(win) {
  // No caller-selected Windows extraction path. This diagnostic intentionally
  // refuses redirected paths and junctions, and relies on the user's private
  // LocalAppData ACL. The native harness must verify that ACL independently.
  const home=os.homedir();
  const candidate=win?p.join(home,'AppData','Local'):p.join(home,'stage-parent');
  const canonical=fs.realpathSync.native(candidate);
  const cmp=s=>win?s.toLowerCase():s;
  const stat=fs.lstatSync(candidate);
  requireTrue(p.isAbsolute(home)&&cmp(p.normalize(candidate))===cmp(canonical)&&stat.isDirectory()&&!stat.isSymbolicLink(),'SHELL_STAGE_PARENT_UNSAFE');
  if(!win)requireTrue(stat.uid===process.getuid()&&(stat.mode&0o077)===0,'SHELL_STAGE_PARENT_UNSAFE');
  else {
    requireTrue(/^[A-Za-z]:\\Users\\[^\\]+\\AppData\\Local$/i.test(canonical)
      &&cmp(fs.realpathSync.native(home))===cmp(p.normalize(home)),'SHELL_STAGE_PARENT_UNSAFE');
  }
  return canonical;
}
async function run() {
  const args=process.argv.slice(2), win=sea.isSea();
  let files;
  if(win) {
    requireTrue(process.platform==='win32'&&process.arch==='x64','SHELL_PLATFORM');
    if(args.length===1&&args[0]==='--node-notices')return void process.stdout.write(exact(asset('node-notices'),licenseHash,'SHELL_LICENSE_MISMATCH'));
    requireTrue(args.length===1&&args[0]==='--run-private-shell','SHELL_EXPLICIT_CONSENT_REQUIRED');
    files=verifiedAssets(name=>asset('payload/'+name),asset('windows-app-readiness'),asset('node-notices'),asset('shutdown-phase-probe'),asset('software-hardware-readings'));
  } else {
    requireTrue(process.platform==='linux'&&args.length===4&&args[0]==='--linux-build-control'&&args.slice(1).every(p.isAbsolute),'SHELL_PLATFORM');
    files=verifiedAssets(name=>fs.readFileSync(p.join(args[1],name)),fs.readFileSync(args[2]),fs.readFileSync(args[3]),fs.readFileSync('instrumented-server.js'),fs.readFileSync('hardwareVector.software.js'));
  }
  const stage=fs.mkdtempSync(p.join(safeParent(win),'CHLOQ-Private-Shell-'),{encoding:'utf8'});
  const cleanup=()=>{try{fs.rmSync(stage,{recursive:true,force:true});}catch{}};
  process.once('exit',cleanup);
  try {
    const code=p.join(stage,'application'), data=p.join(stage,'data');
    fs.mkdirSync(code,{mode:0o700});fs.mkdirSync(data,{mode:0o700});
    for(const [name,b] of files) {
      const dest=p.join(code,...name.split('/'));
      fs.mkdirSync(p.dirname(dest),{recursive:true,mode:0o700});
      fs.writeFileSync(dest,b,{flag:'wx',mode:0o600});
    }
    for(const [name,b] of files) {
      const dest=p.join(code,...name.split('/')),st=fs.lstatSync(dest);
      requireTrue(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&sha(fs.readFileSync(dest))===sha(b),'SHELL_STAGED_FILE_MISMATCH');
    }
    for(const key of Object.keys(process.env))if(/^(?:CHLOQ_|GEMINI_API_KEY$|GOOGLE_API_KEY$|NVIDIA_API_KEY$)/i.test(key))delete process.env[key];
    const env={CHLOQ_HOST:'127.0.0.1',CHLOQ_PORT:'0',
      CHLOQ_KEYSTORE_DIR:p.join(data,'keys'),CHLOQ_PROJECT_MEMORY_DIR:p.join(data,'projects'),
      CHLOQ_MODEL_DIR:p.join(data,'no-models'),CHLOQ_LLAMA_BIN:p.join(data,'no-runtime.exe'),
      ...(win?{CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:'1'}:{})};
    Object.assign(process.env,env);
    const load=name=>import(pathToFileURL(p.join(code,name)).href);
    const {collectReadiness,readDiagnosticJson}=await load('backend/readinessReport.js');
    const report=collectReadiness({profile:'app',projectRoot:code,host:env.CHLOQ_HOST,
      registry:readDiagnosticJson(p.join(code,'backend/models.json')),
      config:readDiagnosticJson(p.join(code,'backend/config.json'))});
    requireTrue(report.scope==='application_prerequisites_only'&&report.ready===true
      &&report.localInferenceReady===false&&report.reservationAcquired===false
      &&report.runtime?.state==='missing'&&report.model?.state==='missing','SHELL_NOT_READY');
    process.stdout.write(JSON.stringify({event:'private_shell_preflight',mode:'software_only',baseRevision,readinessCommit,host:'127.0.0.1',inference:false})+'\n');
    // Import the real on-disk ESM entrypoint. Never spawn process.execPath (the SEA).
    await load('backend/server.js');
    let stopSeen=false;
    // This diagnostic takes Stop only over its inherited private stdin.
    // Do not rely on transport EOF for an explicit Windows Stop.
    const stop = reason => {
      if(stopSeen)return;
      stopSeen=true;
      process.stdout.write(JSON.stringify({event:'private_shell_stop',reason})+'\n');
      process.stdin.pause();
      process.stdin.destroy();
      process.emit('SIGTERM');
    };
    process.stdin.on('data',chunk=>{
      if(Buffer.isBuffer(chunk)&&chunk.length===1&&chunk[0]===83)stop('explicit');
      else stop('invalid-control');
    });
    process.stdin.once('end',()=>stop('eof'));
    process.stdin.once('error',()=>stop('transport-error'));
    process.stdin.resume();
  }catch(error){cleanup();throw error;}
}
run().catch(e=>{
  console.error(/^SHELL_[A-Z_]+$/.test(e?.code??'')?e.code:'SHELL_START_FAILED');
  process.exitCode=1;
});
