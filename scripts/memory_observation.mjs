import {getSystemMetrics} from '../backend/hardwareVector.js';
// Public host counters only. Bounded passive observation; no inference/reclaim.
const duration=Number(process.argv[2]??60),interval=Number(process.argv[3]??10);
if(process.argv.length>4||!Number.isInteger(duration)||duration<10||duration>3600
  || !Number.isInteger(interval)||interval<5||interval>60||interval>duration)throw new Error('duration10..3600 seconds, interval5..60 seconds');
const started=performance.now();let samples=0,availableLow=Infinity,temperatureHigh=-Infinity;
const initial=await getSystemMetrics();let last=initial;
const emit=m=>{
  samples++;
  if(Number.isFinite(m.ram_available_mb))availableLow=Math.min(availableLow,m.ram_available_mb);
  if(Number.isFinite(m.cpu_temp_celsius))temperatureHigh=Math.max(temperatureHigh,m.cpu_temp_celsius);
  console.log(JSON.stringify({
    observedAt:m.observed_at,elapsedMs:Math.round(performance.now()-started),platform:m.platform,
    availableMb:m.ram_available_mb,totalMb:m.ram_total_mb,cpuUsagePercent:m.cpu_usage_percent,
    temperatureC:m.cpu_temp_celsius,temperatureSource:m.metric_sources.cpu_temperature,
    cpuSource:m.metric_sources.cpu_usage,memorySource:m.metric_sources.memory,telemetry:m.memory_telemetry
  }));
};
emit(initial);
while(performance.now()-started<duration*1000){
  await new Promise(resolve=>setTimeout(resolve,Math.min(interval*1000,duration*1000-(performance.now()-started))));
  last=await getSystemMetrics();emit(last);
}
const delta={};for(const [key,value]of Object.entries(last.memory_telemetry.paging??{})) {
  const before=initial.memory_telemetry.paging?.[key];
  delta[key]=Number.isFinite(before)&&Number.isFinite(value)&&value>=before?value-before:null;
}
console.log(JSON.stringify({summary:true,elapsedMs:Math.round(performance.now()-started),samples,
  availableLowMb:Number.isFinite(availableLow)?availableLow:null,
  temperatureHighC:Number.isFinite(temperatureHigh)?temperatureHigh:null,pagingDeltas:delta,
  scope:'Passive sampled counters only; not inference peak evidence or causal recovery'}));
