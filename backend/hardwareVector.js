import os from 'os';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import {observedCpuTemperature,observedAvailableRam} from './admission.js';
import { memoryTelemetrySnapshot } from './memoryTelemetry.js';
import { readCgroupMemory, constrainMemory } from './cgroupMemory.js';

const platform = process.platform;
const MB = 1024 * 1024;
const stamp = (status, origin, observedAt, detail = '') => ({ status, origin, observed_at: observedAt, ...(detail ? { detail } : {}) });
const readText = file => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return null; } };

export function parseNumericReading(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

let windowsProbeInFlight = null;
function runPowerShell(cmd, timeoutMs = 2000) {
  const windows = process.env.SystemRoot;
  if (platform !== 'win32' || !windows || !path.win32.isAbsolute(windows)) return Promise.resolve(null);
  const executable=path.win32.join(windows,'System32','WindowsPowerShell','v1.0','powershell.exe');
  if (!windowsProbeInFlight) {
    windowsProbeInFlight=new Promise(resolve => {
      execFile(executable,['-NoProfile','-NonInteractive','-Command',cmd],
        {timeout:timeoutMs,windowsHide:true,maxBuffer:16*1024},
        (error,stdout) => resolve(error ? null : stdout.trim()));
    }).finally(() => { windowsProbeInFlight=null; });
  }
  return windowsProbeInFlight;
}

function cpuCounters() {
  const cpus = os.cpus();
  if (!cpus.length) return null;
  let idle = 0, total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
  }
  return { idle, total, cores:cpus.length };
}

function getCpuUsage(sampleWindowMs = 350) {
  return new Promise(resolve => {
    const start = cpuCounters();
    setTimeout(() => {
      const end = cpuCounters();
      if (!start || !end || end.cores !== start.cores) return resolve(null);
      const total = end.total-start.total, idle = end.idle-start.idle;
      if(!Number.isSafeInteger(total)||!Number.isSafeInteger(idle)||total<=0||idle<0||idle>total)return resolve(null);
      resolve({busy_ms:total-idle,total_ms:total,sampled_logical_cores:end.cores});
    }, sampleWindowMs);
  });
}

function linuxMemory() {
  const text = readText('/proc/meminfo');
  if (!text) return null;
  const values = Object.fromEntries([...text.matchAll(/^(\w+):\s+(\d+) kB$/gm)].map(m => [m[1], Number(m[2])]));
  if (!values.MemTotal || values.MemAvailable == null) return null;
  return {
    totalMb: Math.floor(values.MemTotal / 1024), availableMb: Math.floor(values.MemAvailable / 1024),
    swapTotalMb: Math.round((values.SwapTotal || 0) / 1024), swapFreeMb: Math.round((values.SwapFree || 0) / 1024)
  };
}

function optionalSensorEntries(root) {
  try { return fs.readdirSync(root); }
  catch (error) {
    if (error.code==='ENOENT'||error.code==='ENOTDIR') return [];
    throw error;
  }
}

export function linuxCpuTemperature() {
  const root = '/sys/class/hwmon';
  const thermal = '/sys/class/thermal';
  const candidates = [];
  try {
    for (const entry of optionalSensorEntries(root)) {
      const dir = path.join(root, entry);
      const chip = readText(path.join(dir, 'name'));
      if (!chip) return null;
      // Only CPU-specific hwmon drivers establish CPU temperature provenance.
      if (!['k10temp','coretemp','zenpower','k8temp'].includes(chip)) continue;
      for (const file of fs.readdirSync(dir).filter(name => /^temp\d+_input$/.test(name))) {
        const value = Number(readText(path.join(dir, file))) / 1000;
        if (!Number.isFinite(value) || value <= 0 || value >= 150) return null;
        const prefix = file.replace('_input', '');
        const label = readText(path.join(dir, `${prefix}_label`)) || prefix;
        candidates.push({ value, chip, label, file: path.join(dir, file) });
      }
    }
    // Linux's Intel package digital sensor may be exported as a thermal
    // zone rather than hwmon. Generic ACPI and device zones are not CPU evidence.
    for (const entry of optionalSensorEntries(thermal)) {
      if (!/^thermal_zone\d+$/.test(entry)) continue;
      const dir = path.join(thermal, entry);
      const chip = readText(path.join(dir, 'type'));
      if (!chip) return null;
      if (chip !== 'x86_pkg_temp') continue;
      const file = path.join(dir, 'temp');
      const value = Number(readText(file)) / 1000;
      if (!Number.isFinite(value) || value <= 0 || value >= 150) return null;
      candidates.push({value,chip,label:'CPU package',file});
    }
  } catch { return null; /* Incomplete CPU sensor enumeration cannot establish safety. */ }
  candidates.sort((a, b) => b.value - a.value);
  return candidates[0] || null;
}

function linuxPower() {
  const root = '/sys/class/power_supply';
  let battery = null, mains = null;
  try {
    for (const entry of fs.readdirSync(root)) {
      const dir = path.join(root, entry);
      const type = readText(path.join(dir, 'type'));
      if (type === 'Battery' && !battery) battery = { entry, dir };
      if (['Mains', 'USB', 'USB_C'].includes(type) && !mains) mains = { entry, dir };
    }
  } catch { /* power interface absent */ }
  const capacity = battery ? parseNumericReading(readText(path.join(battery.dir, 'capacity'))) : null;
  const online = mains ? parseNumericReading(readText(path.join(mains.dir, 'online'))) : null;
  return {
    battery: Number.isFinite(capacity) && capacity >= 0 && capacity <= 100 ? capacity : null,
    batteryPath: battery ? path.join(battery.dir, 'capacity') : null,
    plugged: online === 0 || online === 1 ? online === 1 : null,
    mainsPath: mains ? path.join(mains.dir, 'online') : null
  };
}

export function windowsHardwareReadings(tempRaw, batteryRaw, statusRaw, observedAt) {
  const raw = parseNumericReading(tempRaw);
  const temperature = raw===null ? null : raw/10-273.15;
  const zone = temperature>0 && temperature<150 ? Math.round(temperature*10)/10 : null;
  const charge = parseNumericReading(batteryRaw);
  const battery = charge!==null && charge>=0 && charge<=100 ? charge : null;
  const status = parseNumericReading(statusRaw);
  // Win32_Battery 1 is discharging, 2 is AC access. A full or low battery
  // status does not establish the power source. Do not guess from a number.
  const plugged = status===1 ? false : status===2 ? true : null;
  return {
    cpu_temp_celsius:null, windows_thermal_zone_celsius:zone, battery_percent:battery, is_plugged_in:plugged,
    sources: {
      cpu_temperature:stamp('unavailable','No verified Windows CPU sensor',observedAt),
      windows_thermal_zone:stamp(zone===null?'unavailable':'measured','Windows ACPI thermal zone (not CPU)',observedAt),
      battery:stamp(battery===null?'unavailable':'measured','Windows WMI battery',observedAt),
      power:stamp(plugged===null?'unavailable':'measured','Windows WMI battery status',observedAt)
    }
  };
}

async function platformReadings(observedAt) {
  if (platform === 'linux') {
    const temp = linuxCpuTemperature();
    const power = linuxPower();
    return {
      cpu_temp_celsius: temp ? Math.round(temp.value * 10) / 10 : null,
      battery_percent: power.battery, is_plugged_in: power.plugged,
      sources: {
        cpu_temperature: temp ? stamp('measured', temp.file, observedAt, `${temp.chip} ${temp.label}`) : stamp('unavailable', 'Linux CPU sensors', observedAt),
        battery: power.battery != null ? stamp('measured', power.batteryPath, observedAt) : stamp('unavailable', 'Linux power_supply', observedAt),
        power: power.plugged != null ? stamp('measured', power.mainsPath, observedAt) : stamp('unavailable', 'Linux power_supply', observedAt)
      }
    };
  }
  if (platform === 'win32') {
    // The status and charge must refer to the same battery sample. An
    // unavailable diagnostic never substitutes for CPU/package temperature.
    const raw=await runPowerShell([
      '$zone=Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1',
      '$battery=Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1',
      '@{ zone=$zone.CurrentTemperature; charge=$battery.EstimatedChargeRemaining; status=$battery.BatteryStatus } | ConvertTo-Json -Compress'
    ].join('; '));
    let reading;
    try { reading=JSON.parse(raw); } catch { /* diagnostics unavailable */ }
    const numberText = value => Number.isFinite(value) ? String(value) : null;
    return windowsHardwareReadings(numberText(reading?.zone),numberText(reading?.charge),numberText(reading?.status),observedAt);
  }
  const unavailable = name => stamp('unavailable', `${platform} ${name}`, observedAt);
  return { cpu_temp_celsius: null, battery_percent: null, is_plugged_in: null, sources: {
    cpu_temperature: unavailable('temperature sensors'), battery: unavailable('battery interface'), power: unavailable('power interface')
  }};
}

export async function getSystemMetrics({sampleCpu=true}={}) {
  if(typeof sampleCpu!=='boolean')throw new Error('Invalid CPU sampling selection');
  const observedAt = new Date().toISOString();
  const [cpuSample, platformData] = await Promise.all([sampleCpu?getCpuUsage():Promise.resolve(null), platformReadings(observedAt)]);
  const linuxMem = platform === 'linux' ? linuxMemory() : null;
  const hostTotalMb = platform==='linux' ? linuxMem?.totalMb ?? null : Math.floor(os.totalmem() / MB);
  const hostAvailableMb = platform==='linux' ? linuxMem?.availableMb ?? null : Math.floor(os.freemem() / MB);
  const constraints = readCgroupMemory();
  const effective = constrainMemory({totalMb:hostTotalMb,availableMb:hostAvailableMb},constraints);
  const {totalMb,availableMb} = effective;
  const cpu=cpuSample ? Math.round(1000*cpuSample.busy_ms/cpuSample.total_ms)/10 : null;
  const swapTotalMb = linuxMem?.swapTotalMb ?? null;
  const swapFreeMb = linuxMem?.swapFreeMb ?? null;
  let disk = null;
  try {
    const value=fs.statfsSync(process.cwd());
    const free=value.bavail*value.bsize, total=value.blocks*value.bsize;
    if(Number.isSafeInteger(free)&&Number.isSafeInteger(total)&&free>=0&&total>0&&free<=total)disk={free,total};
  } catch { /* unavailable */ }
  return {
    observed_at: observedAt, platform, architecture:process.arch, cpu_usage_percent:cpu, cpu_sample:cpuSample,
    cpu_logical_cores:os.cpus().length||null, cpu_parallelism:os.availableParallelism(),
    load_average_1m: platform === 'win32' ? null : Math.round(os.loadavg()[0] * 100) / 100,
    ram_available_mb: availableMb, ram_free_mb: availableMb, ram_total_mb: totalMb,
    ram_occupied_mb: totalMb>0&&availableMb!==null ? totalMb-availableMb : null,
    ram_used_percent: totalMb>0&&availableMb!==null?Math.round((1 - availableMb / totalMb) * 1000) / 10:null,
    host_ram_total_mb: hostTotalMb, host_ram_available_mb: hostAvailableMb, memory_constraints: constraints,
    swap_used_mb: swapTotalMb == null ? null : swapTotalMb - swapFreeMb, swap_total_mb: swapTotalMb,
    swap_free_mb: swapFreeMb,
    memory_telemetry: memoryTelemetrySnapshot(),
    disk_free_gb: disk ? Math.round((disk.free / 1024 ** 3) * 10) / 10 : null,
    disk_total_gb: disk ? Math.round((disk.total / 1024 ** 3) * 10) / 10 : null,
    cpu_temp_celsius: platformData.cpu_temp_celsius,
    windows_thermal_zone_celsius:platformData.windows_thermal_zone_celsius??null,
    battery_percent: platformData.battery_percent,
    is_plugged_in: platformData.is_plugged_in,
    metric_sources: {
      cpu_usage: stamp(!sampleCpu?'not_requested':cpu == null ? 'unavailable' : 'measured',
        sampleCpu?'Node os.cpus delta (350 ms)':'CPU sampling omitted for explicit deterministic tools', observedAt),
      memory: stamp(effective.status, platform==='linux'?'Linux host memory bounded by visible cgroup v2':'Node os memory API', observedAt),
      host_memory: stamp(platform==='linux'&&!linuxMem?'unavailable':'measured',platform==='linux'?'/proc/meminfo MemAvailable':'Node os memory API',observedAt),
      load_average: stamp(platform === 'win32' ? 'unavailable' : 'measured', 'Node os.loadavg', observedAt),
      disk: stamp(disk ? 'measured' : 'unavailable', 'filesystem statfs for CHLOQ working directory', observedAt),
      ...platformData.sources
    }
  };
}

export function calculateHardwareCapacity(metrics = {}) {
  const finiteIn = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const available=observedAvailableRam(metrics);
  const total = metrics.ram_total_mb;
  const cpuKnown = finiteIn(metrics.cpu_usage_percent, 0, 100);
  const temperature=observedCpuTemperature(metrics);
  const temperatureKnown=temperature!==null;
  const memoryKnown = Number.isFinite(total) && total > 0 && finiteIn(available, 0, total);
  const components = {
    cpu_headroom: cpuKnown ? 1 - metrics.cpu_usage_percent / 100 : 0,
    memory_headroom: memoryKnown ? available / total : 0,
    thermal_headroom: temperatureKnown ? Math.max(0, Math.min(1, (90 - temperature) / 50)) : 0
  };
  // Geometric aggregation: an exhausted resource cannot be averaged away.
  // This is a dimensionless heuristic, NOT measured FLOPS or model quality.
  const score = Math.round(1000 * Math.cbrt(components.cpu_headroom * components.memory_headroom * components.thermal_headroom));
  return {
    version: 'hardware-only-v1', score, scale: [0, 1000], components,
    is_calibrated: false, complexity_included: false,
    local_admission_override: false,
    input_quality: { cpu_usage: cpuKnown ? 'measured' : 'unavailable',
      cpu_temperature: temperatureKnown ? 'measured' : 'unavailable',
      memory: memoryKnown ? 'measured' : 'unavailable' },
    note: 'Heuristic relative headroom only; per-model RAM, thermal and capability gates remain authoritative.'
  };
}

export function calculateVector(metrics, complexity) {
  const capacity = calculateHardwareCapacity(metrics);
  const c3 = Math.max(0, Math.min(100, Math.round(Number(complexity) || 0)));
  const c1 = Math.round(100 * (1 - Math.sqrt(capacity.components.cpu_headroom * capacity.components.thermal_headroom)));
  const c2 = Math.round(100 * (1 - capacity.components.memory_headroom));
  const local = Number(Math.min(0.9, capacity.score / 1000).toFixed(2));
  return {
    algorithm: 'Hardware-only headroom heuristic v1',
    vector: { c1, c2, c3 },
    hardware_capacity: capacity,
    ratio: { local, cloud: Number((1 - local).toFixed(2)) },
    input_quality: { ...capacity.input_quality, complexity: 'estimated_display_only', power: 'not_used_in_capacity' }
  };
}
