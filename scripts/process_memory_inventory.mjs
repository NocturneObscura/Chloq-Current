import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

export function parsePssMiB(text) {
  const match=text.match(/^Pss:\s+(\d+)\s+kB\s*$/m);
  if(!match) return null;
  const kb=Number(match[1]);
  return Number.isSafeInteger(kb)?kb/1024:null;
}

export function processMemoryInventory(root='/proc') {
  const groups=new Map();let unreadable=0;
  for(const entry of fs.readdirSync(root)) {
    if(!/^\d+$/.test(entry)) continue;
    try {
      // Names and counters only: never inspect arguments, environment or maps.
      const name=fs.readFileSync(`${root}/${entry}/comm`,'utf8').trim();
      const pss=parsePssMiB(fs.readFileSync(`${root}/${entry}/smaps_rollup`,'utf8'));
      if(pss===null) {unreadable++;continue;}
      const row=groups.get(name)||{name,processes:0,pssMiB:0};
      row.processes++;row.pssMiB+=pss;groups.set(name,row);
    } catch {unreadable++;}
  }
  return {observedAt:new Date().toISOString(),unreadable,
    groups:[...groups.values()].sort((a,b)=>b.pssMiB-a.pssMiB),
    scope:'Readable process PSS only; sequential samples, not total host memory or guaranteed reclaimable RAM'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(processMemoryInventory(),null,2));
