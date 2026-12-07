import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
const spawnSync=childProcess.spawnSync;
childProcess.spawnSync=(file,args,options)=>{
  if(file!==process.execPath||!Array.isArray(args)||!String(args[0]).endsWith('/scripts/doctor.mjs')
    ||JSON.stringify(args.slice(1))!==JSON.stringify(['--profile','app','--json']))throw Error('PREVIEW_UNEXPECTED_SUBPROCESS');
  return spawnSync(file,args,options);
};
for(const name of ['exec','execSync','execFile','execFileSync','spawn','fork'])childProcess[name]=()=>{throw Error('PREVIEW_NATIVE_SUBPROCESS_FORBIDDEN');};
syncBuiltinESMExports();
globalThis.fetch=async()=>{throw Error('PREVIEW_OUTBOUND_FORBIDDEN');};
