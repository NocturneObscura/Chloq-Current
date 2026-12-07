// Public browser/notes workflow only: no native processes or outbound model/search.
import childProcess from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';
for(const name of ['exec','execSync','execFile','execFileSync','spawn','spawnSync','fork'])childProcess[name]=()=>{throw Error('SOURCE_DRAFT_NATIVE_FORBIDDEN');};
syncBuiltinESMExports();
globalThis.fetch=async()=>{throw Error('SOURCE_DRAFT_OUTBOUND_FORBIDDEN');};
