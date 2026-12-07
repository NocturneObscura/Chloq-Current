import fs from 'node:fs';
import path from 'node:path';

const ROOT='/sys/fs/cgroup',MiB=1024**2,MAX_TEXT=16384;
const scope='Visible Linux cgroup-v2 hierarchy only; hidden namespace ancestors are not observable. Sequential counters; no swap or cache-reclaim credit.';
export function readCgroupMemory({readFile=fs.readFileSync,platform=process.platform,statFs=fs.statfsSync}={}) {
  if(platform!=='linux')return {status:'not_applicable',limitMb:null,availableMb:null,scope:'Non-Linux host memory API'};
  const unavailable=reason=>({status:'unavailable',reason,limitMb:null,availableMb:null,scope});
  const read=(file,limit=MAX_TEXT)=>{
    const value=readFile(file,'utf8');
    if(typeof value!=='string'||value.length>limit)throw Error('bounded_read');
    return value.trim();
  };
  const number=text=>{
    if(!/^\d+$/.test(text)||!Number.isSafeInteger(Number(text)))throw Error('invalid_counter');
    return Number(text);
  };
  let rootMountObservation=null;
  const proveNativeRoot=()=>{
    // Only the real hierarchy root lacks memory.max. Do not infer that from ENOENT alone.
    const mountinfo=read('/proc/self/mountinfo',256*1024);
    const decode=value=>value.replace(/\\(040|011|012|134)/g,(_,octal)=>String.fromCharCode(parseInt(octal,8)));
    const mounts=mountinfo.split('\n').map(line=>{
      const halves=line.split(' - '),left=halves[0].split(' '),right=halves[1]?.split(' ');
      if(halves.length!==2||left.length<6||!right||right.length<3)throw Error('invalid_mountinfo');
      return {root:decode(left[3]),point:decode(left[4]),type:right[0]};
    });
    const roots=mounts.filter(m=>m.point===ROOT);
    if(roots.length!==1||roots[0].root!=='/'||roots[0].type!=='cgroup2'
      ||mounts.some(m=>m.point.startsWith(ROOT+'/'))||Number(statFs(ROOT).type)!==0x63677270)
      throw Error('unproved_hierarchy_root');
    if(rootMountObservation!==null&&rootMountObservation!==mountinfo)throw Error('mount_changed');
    rootMountObservation=mountinfo;
  };
  const maximum=directory=>{
    let text;
    try{text=read(directory+'/memory.max');}
    catch(error){
      if(directory!==ROOT||error.code!=='ENOENT')throw error;
      proveNativeRoot();
      return {raw:'native_root_without_limit',value:null};
    }
    return {raw:text,value:text==='max'?null:number(text)};
  };
  try {
    const membership=read('/proc/self/cgroup');
    const matches=membership.split('\n').filter(line=>line.startsWith('0::'));
    if(matches.length!==1)return unavailable('unified_hierarchy_unavailable');
    const group=matches[0].slice(3);
    if(!group.startsWith('/')||/[\x00-\x1f\\]/.test(group)||path.posix.normalize(group)!==group
      ||group.split('/').some(part=>part==='..'||part==='.')||group.split('/').length>33)
      return unavailable('invalid_membership');
    if(!read(ROOT+'/cgroup.controllers').split(/\s+/).includes('memory'))return unavailable('memory_controller_unavailable');
    let directory=group==='/'?ROOT:ROOT+group;
    const observations=[];
    while(true){
      const max=maximum(directory);
      const current=max.value===null?null:number(read(directory+'/memory.current'));
      observations.push({directory,max,current});
      if(directory===ROOT)break;
      directory=path.posix.dirname(directory);
      if(!directory.startsWith(ROOT))return unavailable('invalid_hierarchy');
    }
    // Detect movement or changed limits during this sequential observation.
    if(read('/proc/self/cgroup')!==membership)return unavailable('membership_changed');
    for(const item of observations)if(maximum(item.directory).raw!==item.max.raw)return unavailable('limit_changed');
    const finite=observations.filter(item=>item.max.value!==null);
    return {status:'measured',limitMb:finite.length?Math.floor(Math.min(...finite.map(x=>x.max.value))/MiB):null,
      availableMb:finite.length?Math.floor(Math.min(...finite.map(x=>Math.max(0,x.max.value-x.current)))/MiB):null,
      visibleLevels:observations.length,limited:finite.length>0,scope};
  }catch{return unavailable('constraint_observation_unavailable');}
}

export function constrainMemory(host,constraint) {
  const valid=n=>Number.isFinite(n)&&n>=0;
  const unknown={totalMb:null,availableMb:null,status:'unavailable'};
  if(!host||!valid(host.totalMb)||host.totalMb<=0||!valid(host.availableMb)||host.availableMb>host.totalMb)return unknown;
  if(!constraint||!['measured','not_applicable'].includes(constraint.status))return unknown;
  if(constraint.limitMb===null&&constraint.availableMb===null)
    return {totalMb:Math.floor(host.totalMb),availableMb:Math.floor(host.availableMb),status:'measured'};
  if(!valid(constraint.limitMb)||!valid(constraint.availableMb))return unknown;
  const totalMb=Math.floor(Math.min(host.totalMb,constraint.limitMb));
  return {totalMb,availableMb:Math.floor(Math.min(host.availableMb,constraint.availableMb,totalMb)),status:'measured'};
}
