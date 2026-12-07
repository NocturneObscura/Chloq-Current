import fs from 'node:fs';

// Only explicitly synthetic provider/lifecycle fixtures install this filesystem.
// Production telemetry and unmocked acceptance probes never import it.
export function installHardwareFixture() {
  const read=fs.readFileSync,list=fs.readdirSync;
  const root='/sys/class/hwmon/chloq_test_fixture';
  const counters=new Map([
    ['/proc/self/cgroup','0::/\n'],
    ['/sys/fs/cgroup/cgroup.controllers','cpu memory pids'],
    ['/sys/fs/cgroup/memory.max','max'],
    ['/sys/fs/cgroup/memory.current','0']
  ]);
  fs.readdirSync=function(file,...args){
    if(String(file)==='/sys/class/hwmon')return ['chloq_test_fixture'];
    if(String(file)===root)return ['name','temp1_input','temp1_label'];
    return list.call(this,file,...args);
  };
  fs.readFileSync=function(file,...args){
    const name=String(file);
    if(counters.has(name))return counters.get(name);
    if(name===root+'/name')return 'coretemp';
    if(name===root+'/temp1_label')return 'Synthetic package';
    if(name===root+'/temp1_input')return '45000';
    if(name==='/proc/meminfo')return 'MemTotal: 16384000 kB\nMemAvailable: 12288000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n';
    return read.call(this,file,...args);
  };
  return {counters,restore(){fs.readFileSync=read;fs.readdirSync=list;}};
}
