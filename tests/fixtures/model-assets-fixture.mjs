import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../..',import.meta.url));
export function copyAssetFixture(directory) {
  for(const name of ['backend/modelAssets.js','backend/readinessReport.js','backend/models.json',
    'backend/runtimeAccess.js','backend/runtimePrivacy.js','backend/runtimeTermination.js',
    'backend/platform/linuxRuntimeTermination.js','backend/processIdentity.js','scripts/stop_owned_runtime.py',
    'scripts/resolve_assets.mjs','scripts/verify_models.mjs','scripts/lib/trial_runtime_gate.mjs']) {
    const target=path.join(directory,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(source,name),target);
  }
  fs.writeFileSync(path.join(directory,'package.json'),'{"type":"module"}\n');
}
