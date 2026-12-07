import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {processIdentity,sameProcess} from '../backend/processIdentity.js';
import {resolveModelAssets,modelTierFromCommand} from '../backend/modelAssets.js';
import {readDiagnosticJson} from '../backend/readinessReport.js';
import {superviseRuntimeOwner} from '../backend/runtimeOwnerGuard.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const [ownerText,executable,...args]=process.argv.slice(2);
const ownerPid=Number(ownerText);
const assets=resolveModelAssets({registry:readDiagnosticJson(path.join(root,'backend','models.json')),projectRoot:root});
if(!Number.isInteger(ownerPid)||ownerPid<=1||!executable
  ||fs.realpathSync(executable)!==fs.realpathSync(assets.runtimePath)
  ||modelTierFromCommand([executable,...args],assets)===null)throw new Error('Invalid owned runtime launch');
// No prompt or credential data are accepted or logged by this supervisor.
fs.accessSync('/usr/bin/setpriv',fs.constants.X_OK);
try {
  const owner=processIdentity(ownerPid);
  if(!sameProcess(JSON.parse(process.env.CHLOQ_RUNTIME_OWNER_ID??'null'),owner))
    throw new Error('Owner identity mismatch');
  const result=await superviseRuntimeOwner({owner,executable,args,
    pidFile:path.join(root,'logs','llama-server.pid'),launchRecord:process.env.CHLOQ_RUNTIME_LAUNCH_RECORD});
  process.exitCode=result.ownerLost?0:result.code??1;
} catch {
  console.error('[CHLOQ] OWNED_RUNTIME_GUARD_FAILED');
  // This is a dedicated supervisor, not the application process. A live child
  // handle must not keep it alive after unconfirmed cleanup; pdeath is the safe
  // fallback when identity observation does not authorize another PID signal.
  process.exit(1);
}
