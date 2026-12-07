import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runtimeTerminationSupport} from '../backend/runtimeTermination.js';
import {collectReadiness,readDiagnosticJson} from '../backend/readinessReport.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const options={profile:'local',tier:'3B'};
let json=false,help=false,invalid=false;
for(let i=0;i<args.length;i++) {
  const option=args[i];
  if(option==='--json')json=true;
  else if(option==='--help')help=true;
  else if(option==='--profile'&&['local','app'].includes(args[i+1]))options.profile=args[++i];
  else if(option==='--tier'&&['1B','3B','4B','7B','8B','9B'].includes(args[i+1]))options.tier=args[++i];
  else invalid=true;
}
if(invalid) {
  process.stderr.write('INVALID_ARGUMENT: use --help for supported doctor options.\n');process.exitCode=1;
} else if(help) {
  process.stdout.write('CHLOQ doctor [--json] [--profile local|app] [--tier 1B|3B|4B|7B|8B|9B]\nRead-only: no model launch, provider request, configuration repair or qualification.\n');
} else {
  let report;
  try {
    const registry=readDiagnosticJson(path.join(root,'backend','models.json'));
    const config=readDiagnosticJson(path.join(root,'backend','config.json'));
    // No runtime/server/credential imports. Only fixed host metrics are sampled.
    let metrics={};
    if(process.platform==='linux') {
      const {getSystemMetrics}=await import('../backend/hardwareVector.js');
      try {metrics=await getSystemMetrics({sampleCpu:false});}catch{}
    } else if(process.platform==='win32'&&options.profile==='local') {
      // Windows exposes available physical RAM even before native qualification.
      metrics={ram_available_mb:Math.floor(os.freemem()/1024**2)};
    }
    report=collectReadiness({...options,registry,config,metrics,projectRoot:root,
      nativeRuntimeSupport:options.profile==='local'?runtimeTerminationSupport():null,
      host:process.env.CHLOQ_HOST||'127.0.0.1'});
  } catch {
    report={schemaVersion:1,scope:'diagnostic_collection_failed',ready:false,exitCode:1,
      localInferenceReady:false,reservationAcquired:false,reason:'DIAGNOSTIC_INPUT_UNAVAILABLE'};
  }
  if(json)process.stdout.write(JSON.stringify(report,null,2)+'\n');
  else {
    process.stdout.write(`CHLOQ doctor — ${report.scope}\n`);
    for(const check of report.checks??[])process.stdout.write(`${check.id}: ${check.status}${check.reason?' ('+check.reason+')':''}\n`);
    process.stdout.write(report.ready?'Application prerequisites observed; local inference remains unqualified.\n'
      :'Not ready: local integrity, qualification and actual execution admission are not established.\n');
  }
  process.exitCode=report.exitCode;
}
