import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export function reclaimTarget(cgroupText,uid) {
  if(!Number.isInteger(uid)||uid<1) throw new Error('Invalid user');
  const row=cgroupText.trim().split('\n').find(line=>line.startsWith('0::'));
  const value=row?.slice(3);
  const prefix=`/user.slice/user-${uid}.slice/user@${uid}.service/app.slice/`;
  if(!value?.startsWith(prefix)||value.includes('..')||value.slice(prefix.length).includes('/')
    || !/^app-[a-zA-Z0-9_.@\\-]+\.scope$/.test(value.slice(prefix.length)))
    throw new Error('Only the current leaf application scope may be reclaimed');
  return path.join('/sys/fs/cgroup',value);
}
function memory() {
  const text=fs.readFileSync('/proc/meminfo','utf8');
  const value=name=>Number(text.match(new RegExp(`^${name}:\\s+(\\d+) kB$`,'m'))?.[1])*1024;
  return {availableBytes:value('MemAvailable'),swapFreeBytes:value('SwapFree')};
}
function snapshot(target) {
  return {...memory(),cgroupBytes:Number(fs.readFileSync(`${target}/memory.current`,'utf8')),
    cgroupSwapBytes:Number(fs.readFileSync(`${target}/memory.swap.current`,'utf8')),
    psi:fs.readFileSync('/proc/pressure/memory','utf8').trim(),observedAt:new Date().toISOString()};
}
export async function scopedReclaim(apply=false) {
  const target=reclaimTarget(fs.readFileSync('/proc/self/cgroup','utf8'),process.getuid());
  const before=snapshot(target),bytes=256*1024*1024;
  if(!Number.isFinite(before.availableBytes)||before.availableBytes<900*1024*1024
    || !Number.isFinite(before.swapFreeBytes)||before.swapFreeBytes<512*1024*1024
    || !Number.isFinite(before.cgroupBytes)||before.cgroupBytes<512*1024*1024)
    throw new Error('Reclaim preflight rejected');
  let outcome='dry_run';
  if(apply) {
    // Kernel operation, not a regular file edit. No limits or global sysctls changed.
    try {fs.writeFileSync(`${target}/memory.reclaim`,`${bytes} swappiness=max`);outcome='requested';}
    catch(error) {if(error.code==='EAGAIN')outcome='partial_reclaim';else throw error;}
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  const after=snapshot(target);
  return {target,requestedBytes:bytes,outcome,before,after,
    physicalAvailableDeltaBytes:after.availableBytes-before.availableBytes,
    scope:'One bounded current-app anonymous reclaim request; kernel may over/under reclaim; not guaranteed SSD write or sustained recovery'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  if(process.argv.length>3||(process.argv[2]&&!['--apply','--check'].includes(process.argv[2])))throw new Error('Use --check or --apply');
  console.log(JSON.stringify(await scopedReclaim(process.argv[2]==='--apply'),null,2));
}
