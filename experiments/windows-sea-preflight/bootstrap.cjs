'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const sea = require('node:sea');
const manifestHash = '8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5';
const licenseHash = 'ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9';
const sourceRevision = '15a541fef11bd52953f9a10e61a21910b41b2db6';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const asset = name => Buffer.from(sea.getAsset(name));
function requireTrue(check) { if (!check) throw Error('PACKAGING_PREFLIGHT_FAILED'); }
function verify(read, notice) {
  const raw = read('release-manifest.json');
  requireTrue(sha(raw) === manifestHash && sha(notice) === licenseHash);
  const mf = JSON.parse(raw);
  requireTrue(mf.sourceRevision === sourceRevision && mf.files.length === 112 && mf.totalBytes === 750642);
  for (const f of mf.files) {
    const content = read(f.path);
    requireTrue(content.length === f.bytes && sha(content) === f.sha256);
  }
  return {event:'packaging_preflight',validation:'manifest_and_files_verified',sourceRevision,
    manifestSha256:manifestHash,files:mf.files.length,nodeNoticesSha256:licenseHash,
    appStarted:false,nativeInferenceQualified:false,release:'blocked'};
}
try {
  const args = process.argv.slice(2);
  if (sea.isSea()) {
    requireTrue(process.platform === 'win32' && process.arch === 'x64');
    if (args.length === 1 && args[0] === '--node-notices') {
      const notice = asset('node-notices');
      requireTrue(sha(notice) === licenseHash);
      process.stdout.write(notice);
    } else {
      requireTrue(args.length === 0);
      console.log(JSON.stringify(verify(name => asset('payload/' + name),asset('node-notices'))));
    }
  } else {
    requireTrue(args.length === 3 && args[0] === '--linux-build-control' && path.isAbsolute(args[1]) && path.isAbsolute(args[2]));
    console.log(JSON.stringify(verify(name => fs.readFileSync(path.join(args[1],name)),fs.readFileSync(args[2]))));
  }
} catch {
  console.error('PACKAGING_PREFLIGHT_FAILED');
  process.exitCode = 1;
}
