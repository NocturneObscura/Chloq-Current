import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';
async function fixture(work){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-key-corruption-')),before=process.env.CHLOQ_KEYSTORE_DIR;process.env.CHLOQ_KEYSTORE_DIR=dir;
 try{const store=await import('../backend/keyStore.js?corruption='+crypto.randomUUID());await work({dir,store,file:path.join(dir,'keys.enc'),master:path.join(dir,'master.key')});}
 finally{if(before===undefined)delete process.env.CHLOQ_KEYSTORE_DIR;else process.env.CHLOQ_KEYSTORE_DIR=before;fs.rmSync(dir,{recursive:true,force:true});}}
function seal(plaintext,{version=2,key=crypto.randomBytes(32)}={}){
 const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),seed=version===2?key:`chloq-keystore:${os.hostname()}:${os.userInfo().username}:${os.cpus()[0]?.model||'unknown-cpu'}:${os.totalmem()}`;
 const derived=crypto.scryptSync(seed,salt,32,{N:16384,r:8,p:1}),cipher=crypto.createCipheriv('aes-256-gcm',derived,iv),data=Buffer.concat([cipher.update(plaintext),cipher.final()]);
 return {key,envelope:{version,salt:salt.toString('hex'),iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:data.toString('hex')}};
}
const unreadable=e=>e.code==='CHLOQ_KEYSTORE_UNREADABLE'&&e.status===503&&!String(e).includes('PUBLIC_CORRUPT_SENTINEL');
for(const bytes of ['PUBLIC_CORRUPT_SENTINEL not JSON','null','[]','false','{"version":3,"salt":"00","iv":"00","tag":"00","data":"00"}'])
test('existing malformed envelope never becomes an empty replacement: '+bytes.slice(0,20),()=>fixture(({store,file,master,dir})=>{
 fs.writeFileSync(file,bytes,{mode:0o600});assert.throws(()=>store.addKey('gemini','PUBLIC_NEW_FAKE_KEY'),unreadable);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);assert.deepEqual(fs.readdirSync(dir),['keys.enc']);
}));
for(const plaintext of ['null','[]','false','"PUBLIC_CORRUPT_SENTINEL"','{invalid PUBLIC_CORRUPT_SENTINEL','{"gemini":"PUBLIC_CORRUPT_SENTINEL"}','{"gemini":[7]}'])
test('authenticated malformed plaintext is refused before legacy migration: '+plaintext.slice(0,24),()=>fixture(({store,file,master,dir})=>{
 const x=seal(plaintext,{version:1}),bytes=JSON.stringify(x.envelope);fs.writeFileSync(file,bytes,{mode:0o600});
 for(const operation of [()=>store.getKeys('gemini'),()=>store.listKeys('gemini'),()=>store.addKey('gemini','PUBLIC_NEW'),()=>store.removeKey('gemini',0,'0'.repeat(64))])assert.throws(operation,unreadable);
 assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);assert.deepEqual(fs.readdirSync(dir),['keys.enc']);
}));
test('read failure cannot become fresh state or trigger a backup/reset',()=>fixture(({store,file,master,dir})=>{
 const bytes='PUBLIC_CORRUPT_SENTINEL';fs.writeFileSync(file,bytes);const read=fs.readFileSync,copy=fs.copyFileSync,warn=console.warn,error=console.error;let backups=0,logs=0;
 try{fs.readFileSync=function(name,...args){if(String(name)===file)throw Object.assign(Error('PUBLIC_CORRUPT_SENTINEL'),{code:'EIO'});return read.call(this,name,...args);};fs.copyFileSync=()=>{backups++;throw Error('PUBLIC_CORRUPT_SENTINEL');};console.warn=console.error=()=>{logs++;};assert.throws(()=>store.addKey('gemini','PUBLIC_NEW'),unreadable);assert.equal(backups,0);assert.equal(logs,0);}
 finally{fs.readFileSync=read;fs.copyFileSync=copy;console.warn=warn;console.error=error;}
 assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);assert.deepEqual(fs.readdirSync(dir),['keys.enc']);
}));
test('valid legacy migration retains unknown own provider buckets and ordinary CRUD',()=>fixture(({store,file,master})=>{
 const x=seal(JSON.stringify({gemini:['PUBLIC_OLD'],future_provider:['PUBLIC_FUTURE']}),{version:1});fs.writeFileSync(file,JSON.stringify(x.envelope));
 assert.deepEqual(store.getKeys('gemini'),['PUBLIC_OLD']);assert.deepEqual(store.getKeys('future_provider'),['PUBLIC_FUTURE']);assert.equal(JSON.parse(fs.readFileSync(file)).version,2);assert.equal(fs.readFileSync(master).length,32);
 store.addKey('gemini','PUBLIC_NEW');assert.deepEqual(store.getKeys('future_provider'),['PUBLIC_FUTURE']);assert.deepEqual(store.getKeys('gemini'),['PUBLIC_OLD','PUBLIC_NEW']);
}));

for(const version of [0,false,null,'2',3])test('unsupported envelope version is refused before derivation: '+String(version),()=>fixture(({store,file,master})=>{
 const x=seal(JSON.stringify({gemini:['PUBLIC_FAKE_KEY']}),{version:1});x.envelope.version=version;const bytes=JSON.stringify(x.envelope);fs.writeFileSync(file,bytes);
 assert.throws(()=>store.addKey('gemini','PUBLIC_NEW'),unreadable);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);
}));
test('later ENOENT after an existing entry was observed cannot become an empty write',()=>fixture(({store,file,master})=>{
 const bytes='PUBLIC_CORRUPT_SENTINEL';fs.writeFileSync(file,bytes);const read=fs.readFileSync;
 try{fs.readFileSync=function(name,...args){if(String(name)===file)throw Object.assign(Error('synthetic disappearance'),{code:'ENOENT'});return read.call(this,name,...args);};assert.throws(()=>store.addKey('gemini','PUBLIC_NEW'),unreadable);}
 finally{fs.readFileSync=read;}
 assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);
}));
test('nonregular existing entries are refused without following or replacing them',()=>fixture(({store,file,master,dir})=>{
 const target=path.join(dir,'public-target');fs.writeFileSync(target,'PUBLIC_CORRUPT_SENTINEL');fs.symlinkSync(target,file);
 assert.throws(()=>store.addKey('gemini','PUBLIC_NEW'),unreadable);assert.equal(fs.lstatSync(file).isSymbolicLink(),true);assert.equal(fs.readFileSync(target,'utf8'),'PUBLIC_CORRUPT_SENTINEL');assert.equal(fs.existsSync(master),false);
}));

test('credential audit detects the new stat-based read path on a missing store',()=>fixture(async({dir})=>{
 const {spawnSync}=await import('node:child_process');
 const r=spawnSync(process.execPath,['--import','./tests/fixtures/invocation-mocks.mjs','--input-type=module','-e',`import fs from 'node:fs';import assert from 'node:assert/strict';import {getKeys} from './backend/keyStore.js';assert.deepEqual(getKeys('gemini'),[]);assert.match(fs.readFileSync(process.env.CHLOQ_KEYSTORE_DIR+'/request-audit.jsonl','utf8'),/CREDENTIAL_RESOLUTION_ATTEMPT/);`],{cwd:process.cwd(),encoding:'utf8',timeout:10000,env:{...process.env,CHLOQ_KEYSTORE_DIR:dir}});
 assert.equal(r.status,0,r.stderr);
}));

test('filesystem error text cannot impersonate an invalid-master exception',()=>fixture(({store,file,master})=>{
 const bytes='PUBLIC_CORRUPT_SENTINEL';fs.writeFileSync(file,bytes);const read=fs.readFileSync;
 try{fs.readFileSync=function(name,...args){if(String(name)===file)throw Object.assign(Error('EIO: PUBLIC_CORRUPT_SENTINEL/master.key is invalid/keys.enc'),{code:'EIO'});return read.call(this,name,...args);};assert.throws(()=>store.addKey('gemini','PUBLIC_NEW'),unreadable);}
 finally{fs.readFileSync=read;}
 assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);
}));
for(const version of [1,2])test('authenticated invalid UTF8 is refused without migration or replacement, version '+version,()=>fixture(({store,file,master})=>{
 const plaintext=Buffer.concat([Buffer.from('{"gemini":["PUBLIC_'),Buffer.from([255]),Buffer.from('"]}')]);
 const x=seal(plaintext,{version}),bytes=JSON.stringify(x.envelope);fs.writeFileSync(file,bytes);
 if(version===2)fs.writeFileSync(master,x.key);
 for(const operation of [()=>store.getKeys('gemini'),()=>store.addKey('gemini','PUBLIC_NEW')])assert.throws(operation,unreadable);
 assert.equal(fs.readFileSync(file,'utf8'),bytes);
 if(version===2)assert.deepEqual(fs.readFileSync(master),x.key);else assert.equal(fs.existsSync(master),false);
}));
test('strict text decoding does not normalize a legacy JSON BOM into a migratable store',()=>fixture(({store,file,master})=>{
 const x=seal('\ufeff{"gemini":["PUBLIC_OLD"]}',{version:1}),bytes=JSON.stringify(x.envelope);fs.writeFileSync(file,bytes);
 assert.throws(()=>store.getKeys('gemini'),unreadable);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(fs.existsSync(master),false);
}));
test('invalid master length keeps an explicit error and preserves the existing pair',()=>fixture(({store,file,master})=>{
 const x=seal('{"gemini":["PUBLIC_OLD"]}'),bytes=JSON.stringify(x.envelope),invalid=Buffer.from('PUBLIC_INVALID');fs.writeFileSync(file,bytes);fs.writeFileSync(master,invalid);
 for(const operation of [()=>store.getKeys('gemini'),()=>store.addKey('gemini','PUBLIC_NEW')])assert.throws(operation,e=>e.code==='CHLOQ_MASTER_KEY_INVALID'&&e.message==='CHLOQ master.key is invalid');
 assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.deepEqual(fs.readFileSync(master),invalid);
}));
