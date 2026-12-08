// Consumes the output of the separate allowlisted source package verifier.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const [, , template,payload,revision,manifestHash,notice]=process.argv;
assert.ok(path.isAbsolute(payload)&&/^[a-f0-9]{40}$/.test(revision)&&/^[a-f0-9]{64}$/.test(manifestHash));
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(fs.readFileSync(notice)),'ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9');
const manifestSrc=path.join(payload,'release-manifest.json');
const manifest=fs.readFileSync(manifestSrc);
assert.equal(sha(manifest),manifestHash);
const document=JSON.parse(manifest);
assert.equal(document.sourceRevision,revision);
const assets={'node-notices':path.resolve(notice),'payload/release-manifest.json':manifestSrc};
const names=new Set();
for(const item of document.files){
  assert.match(item.path,/^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/);
  assert.ok(item.path.split('/').every(part=>part!=='.'&&part!=='..')&&!names.has(item.path.toLowerCase()));
  names.add(item.path.toLowerCase());
  const file=path.join(payload,item.path);
  const bytes=fs.readFileSync(file);
  assert.equal(bytes.length,item.bytes);
  assert.equal(sha(bytes),item.sha256);
  assets['payload/'+item.path]=file;
}
for(const prefix of ['backend/server.js','backend/config.js','backend/config.json','backend/readinessReport.js','backend/hardwareVector.js'])assert.ok(Object.hasOwn(assets,'payload/'+prefix));
const source=fs.readFileSync(template,'utf8');
assert.equal(source.split('__CHLOQ_VERIFIED_BUILD__').length,2);
const pins=JSON.stringify({manifestHash,baseRevision:revision,files:document.files.length,totalBytes:document.totalBytes});
fs.writeFileSync('bootstrap.cjs',source.replace('__CHLOQ_VERIFIED_BUILD__',()=>pins),{flag:'wx'});
for(const n of ['one','two'])fs.writeFileSync(n+'.json',JSON.stringify({
  main:'bootstrap.cjs',output:n+'.blob',assets,disableExperimentalSEAWarning:true,useSnapshot:false,useCodeCache:false,execArgvExtension:'none'
}),{flag:'wx'});
