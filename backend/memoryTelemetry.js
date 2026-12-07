import fs from 'node:fs';

export function parseMemoryPressure(text) {
  const result={};
  for(const name of ['some','full']) {
    const match=typeof text==='string'?text.match(new RegExp(`^${name} avg10=([\\d.]+) avg60=([\\d.]+) avg300=([\\d.]+) total=(\\d+)$`,'m')):null;
    if(!match)return null;
    const numbers=match.slice(1).map(Number);
    if(!numbers.slice(0,3).every(n=>Number.isFinite(n)&&n>=0&&n<=100)
      || !Number.isSafeInteger(numbers[3])||numbers[3]<0)return null;
    result[name]={avg10:numbers[0],avg60:numbers[1],avg300:numbers[2],totalMicroseconds:numbers[3]};
  }
  return result;
}
export function parsePagingCounters(text) {
  const fields=['pswpin','pswpout','pgmajfault','workingset_refault_anon','workingset_refault_file'];
  return Object.fromEntries(fields.map(name=>{
    const match=typeof text==='string'?text.match(new RegExp(`^${name} (\\d+)$`,'m')):null;
    const value=match?Number(match[1]):NaN;
    return [name,Number.isSafeInteger(value)&&value>=0?value:null];
  }));
}
export function parseSwapDevices(text) {
  if(typeof text!=='string'||!text.startsWith('Filename'))return null;
  const lines=text.trim().split('\n').slice(1);
  const devices=lines.map(line=>{
    const columns=line.trim().split(/\s+/);
    if(columns.length!==5)return null;
    const [device,type,sizeRaw,usedRaw,priorityRaw]=columns;
    const sizeKiB=Number(sizeRaw),usedKiB=Number(usedRaw),priority=Number(priorityRaw);
    if(![sizeKiB,usedKiB,priority].every(Number.isSafeInteger)||sizeKiB<0||usedKiB<0||usedKiB>sizeKiB
      || !['file','partition'].includes(type))return null;
    // Do not disclose arbitrary user file paths through telemetry.
    const kind=/^\/dev\/zram\d+$/.test(device)?'zram':/^\/dev\/(dm-\d+|mapper\/chloq-session-swap)$/.test(device)?'device_mapper':'other';
    return {kind,type,sizeKiB,usedKiB,priority};
  });
  return devices.some(device=>device===null)?null:devices;
}
export function parseZramMemory(text) {
  if(typeof text!=='string')return null;
  const fields=text.trim().split(/\s+/);
  if(fields.length<3||!fields.every(value=>/^\d+$/.test(value)))return null;
  const [originalBytes,compressedBytes,allocatedBytes]=fields.slice(0,3).map(Number);
  if(![originalBytes,compressedBytes,allocatedBytes].every(Number.isSafeInteger)
    || compressedBytes>allocatedBytes)return null;
  return {originalBytes,compressedBytes,allocatedBytes,
    physicalRatio:allocatedBytes>0?originalBytes/allocatedBytes:null,
    scope:'Kernel zram allocation includes overhead; already accounted in physical RAM, never extra admission credit'};
}
export function memoryTelemetrySnapshot() {
  if(process.platform!=='linux')return {status:'unavailable',reason:'platform_not_supported'};
  const read=file=>{try{return fs.readFileSync(file,'utf8');}catch{return null;}};
  const pressure=parseMemoryPressure(read('/proc/pressure/memory'));
  const paging=parsePagingCounters(read('/proc/vmstat'));
  const swaps=parseSwapDevices(read('/proc/swaps'));
  let zram=null;
  try{
    const names=fs.readdirSync('/sys/block').filter(name=>/^zram\d+$/.test(name));
    if(names.length<=64)zram=names.map(name=>({index:Number(name.slice(4)),memory:parseZramMemory(read(`/sys/block/${name}/mm_stat`))}));
  }catch{/* Optional kernel interface remains explicitly unknown. */}
  return {status:pressure&&swaps&&zram&&zram.every(device=>device.memory)&&Object.values(paging).every(n=>n!==null)?'measured':'partial',
    observedAt:new Date().toISOString(),pressure,paging,swaps,zram,
    scope:'Sequential Linux host counters; no swap credit in physical admission, no process/request content'};
}
