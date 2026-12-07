import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
let ready=false;
try {
  if(process.argv.length!==2)throw Error();
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  let incomplete=false;
  try{fs.lstatSync(path.join(root,'.installing'));incomplete=true;}catch(error){if(error.code!=='ENOENT')throw error;}
  if(incomplete)throw Error('Incomplete code install');
  const check=spawnSync(process.execPath,[path.join(root,'scripts/doctor.mjs'),'--profile','app','--json'],
    {encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:10000,maxBuffer:262144});
  const report=JSON.parse(check.stdout);
  ready=check.status===0&&report.scope==='application_prerequisites_only'&&report.ready===true
    &&report.localInferenceReady===false&&report.reservationAcquired===false;
}catch{}
if(!ready){process.stderr.write('PREVIEW_PREREQUISITES_UNAVAILABLE\n');process.exitCode=1;}
else {
  process.stdout.write('CHLOQ local software preview: local inference remains unqualified; no model/runtime is bundled.\n');
  await import('../backend/server.js');
}
