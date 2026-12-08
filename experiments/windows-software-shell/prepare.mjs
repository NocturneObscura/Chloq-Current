import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const [, , payload, ...outputs]=process.argv;
assert.ok(path.isAbsolute(payload)&&outputs.length===2&&outputs[0]!==outputs[1]);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const manifest=fs.readFileSync(path.join(payload,'release-manifest.json'));
assert.equal(sha(manifest),'8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5');
const mf=JSON.parse(manifest);
assert.equal(mf.sourceRevision,'15a541fef11bd52953f9a10e61a21910b41b2db6');
assert.equal(mf.files.length,112);
assert.equal(sha(fs.readFileSync('windows-app-readiness.js')),'cbe262c6654cc5a52fdc672a479babe36c129f237769a30155bf192217fc28ec');
assert.equal(sha(fs.readFileSync('node-license.txt')),'ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9');
assert.equal(sha(fs.readFileSync('instrumented-server.js')),'e7f7065a0843c157983ded078db3935e4e88f8f71fab15a7326468335ed0ba90');
assert.equal(sha(fs.readFileSync('hardwareVector.software.js')),'ea9616a3b26791dc9ed407f98c9006838e4b866897d8f4a511c2c0eae2c31e20');
const assets={'software-hardware-readings':'hardwareVector.software.js','shutdown-phase-probe':'instrumented-server.js','node-notices':'node-license.txt','windows-app-readiness':'windows-app-readiness.js','payload/release-manifest.json':path.join(payload,'release-manifest.json')};
for(const f of mf.files){
 const src=path.join(payload,f.path),bytes=fs.readFileSync(src);
 assert.equal(bytes.length,f.bytes);assert.equal(sha(bytes),f.sha256);
 assets['payload/'+f.path]=src;
}
for(const out of outputs){
 assert.match(out,/^[A-Za-z0-9-]+$/);
 fs.writeFileSync(out+'.json',JSON.stringify({main:'bootstrap.cjs', output:out+'.blob',assets,disableExperimentalSEAWarning:true,useSnapshot:false,useCodeCache:false,execArgvExtension:'none'}),{flag:'wx'});
}
