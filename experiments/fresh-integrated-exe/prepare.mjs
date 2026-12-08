import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const [, , template,payload,revision]=process.argv;
assert.ok(path.isAbsolute(payload)&&/^[a-f0-9]{40}$/.test(revision));
const sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=fs.readFileSync(path.join(payload,'release-manifest.json'));
const mf=JSON.parse(bytes);
assert.equal(mf.sourceRevision,revision);
assert.equal(sha(fs.readFileSync('windows-app-readiness.js')),'cbe262c6654cc5a52fdc672a479babe36c129f237769a30155bf192217fc28ec');
assert.equal(sha(fs.readFileSync('node-license.txt')),'ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9');
const assets={'software-hardware-readings':'hardwareVector.software.js','shutdown-phase-probe':'instrumented-server.js','node-notices':'node-license.txt','windows-app-readiness':'windows-app-readiness.js','payload/release-manifest.json':path.join(payload,'release-manifest.json')};
for(const f of mf.files){
 const src=path.join(payload,f.path),data=fs.readFileSync(src);
 assert.equal(data.length,f.bytes);assert.equal(sha(data),f.sha256);
 assets['payload/'+f.path]=src;
}
const hardware=fs.readFileSync(path.join(payload,'backend/hardwareVector.js'),'utf8');
const original='    const raw=await runPowerShell([';
const patched="    const raw=process.env.CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL === '1' ? null : await runPowerShell([";
assert.equal(hardware.split(original).length,2,'unexpected integrated WMI boundary');
const software=hardware.replace(original,()=>patched);
assert.equal(software.replace(patched,()=>original),hardware);
fs.writeFileSync('hardwareVector.software.js',software,{flag:'wx'});
const view={manifestHash:sha(bytes),baseRevision:revision,files:mf.files.length,totalBytes:mf.totalBytes,
 serverSha:sha(fs.readFileSync('instrumented-server.js')),hardwareSha:sha(software)};
const front=mf.files.find(f=>f.path==='frontend/app.js');
assert.ok(front?.bytes&&/^[a-f0-9]{64}$/.test(front.sha256));
const script=fs.readFileSync(template,'utf8');
assert.equal(script.split('__CHLOQ_VERIFIED_BUILD__').length,2);
fs.writeFileSync('bootstrap.cjs',script.replace('__CHLOQ_VERIFIED_BUILD__',()=>JSON.stringify(view)),{flag:'wx'});
for(const out of ['one','two'])fs.writeFileSync(out+'.json',JSON.stringify({
 main:'bootstrap.cjs',output:out+'.blob',assets,disableExperimentalSEAWarning:true,useSnapshot:false,useCodeCache:false,execArgvExtension:'none'
}),{flag:'wx'});
fs.writeFileSync('verified-receipt.json',JSON.stringify({...view,frontendSha:front.sha256,frontendBytes:front.bytes}),{flag:'wx'});
