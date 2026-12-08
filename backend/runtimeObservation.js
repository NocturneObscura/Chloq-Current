import fs from 'node:fs';
import path from 'node:path';
import {modelTierFromCommand} from './modelAssets.js';
import {processIdentity,sameProcess} from './processIdentity.js';

// Observation is not a launch or recovery capability. Until a native Windows
// provider is qualified, do not read a Linux record or claim a resident tier there.
export function observeOwnedRuntime({root,status,withRss=false,platform=process.platform}) {
  if(platform!=='linux')return null;
  try {
    const record=path.join(root,'logs','llama-server.pid');
    const pid=Number(fs.readFileSync(record,'utf8').trim());
    if(!Number.isInteger(pid)||pid<=1)return null;
    const identity=JSON.parse(fs.readFileSync(record+'.identity','utf8'));
    if(!sameProcess(identity,processIdentity(pid)))return null;
    const args=fs.readFileSync(`/proc/${pid}/cmdline`,'utf8').split('\0');
    if(fs.realpathSync(`/proc/${pid}/exe`)!==fs.realpathSync(status.runtime.executable))return null;
    const tier=modelTierFromCommand(args,status);
    if(tier===null)return null;
    let rssMiB=null;
    if(withRss){
      const raw=fs.readFileSync(`/proc/${pid}/status`,'utf8').match(/^VmRSS:\s+(\d+) kB$/m)?.[1];
      const kb=raw?Number(raw):NaN;
      if(Number.isSafeInteger(kb))rssMiB=kb/1024;
    }
    if(!sameProcess(identity,processIdentity(pid)))return null;
    return {identity,args,tier,rssMiB};
  } catch { return null; }
}
