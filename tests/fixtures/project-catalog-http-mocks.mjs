// Isolated public catalog fixtures only. No provider, credential or native work.
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import https from 'node:https';
import {syncBuiltinESMExports} from 'node:module';
import {createPrivacyToken} from '../../backend/privacyBoundary.js';

const auditRoot=process.env.CHLOQ_CATALOG_AUDIT_DIR,records=process.env.CHLOQ_PROJECT_MEMORY_DIR;
if(!auditRoot||!records)throw Error('PUBLIC_CATALOG_FIXTURE_REQUIRES_ISOLATED_ROOTS');
const append=fs.appendFileSync.bind(fs),exists=fs.existsSync.bind(fs);
const audit=event=>append(path.join(auditRoot,'audit.jsonl'),JSON.stringify(event)+'\n');
const now=Date.now;
Date.now=()=>now()+(exists(path.join(auditRoot,'expired-clock'))?13*60*60*1000:0);
fs.writeFileSync(path.join(auditRoot,'synthetic-token.json'),JSON.stringify({token:createPrivacyToken()}));
for(const method of ['existsSync','lstatSync','readdirSync','openSync','readFileSync','writeFileSync','mkdirSync','renameSync','unlinkSync','chmodSync']) {
  const original=fs[method].bind(fs);
  fs[method]=function(file,...args) {
    if(typeof file==='string'&&(file===records||file.startsWith(records+path.sep)))audit({type:'STORE_IO',method,name:path.basename(file)});
    if(typeof file==='string'&&(file===process.env.CHLOQ_KEYSTORE_DIR||file.startsWith(process.env.CHLOQ_KEYSTORE_DIR+path.sep))) {
      audit({type:'FORBIDDEN_CREDENTIAL_IO',method});throw Error('PUBLIC_FORBIDDEN_CREDENTIAL_IO');
    }
    return original(file,...args);
  };
}
globalThis.fetch=async()=>{audit({type:'FORBIDDEN_FETCH'});throw Error('PUBLIC_FORBIDDEN_FETCH');};
https.request=()=>{audit({type:'FORBIDDEN_NATIVE_HTTPS'});throw Error('PUBLIC_FORBIDDEN_NATIVE_HTTPS');};
for(const method of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork'])childProcess[method]=()=>{
  audit({type:'FORBIDDEN_PROCESS'});throw Error('PUBLIC_FORBIDDEN_PROCESS');
};
syncBuiltinESMExports();
