import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolveModelAssets} from '../backend/modelAssets.js';

const args=process.argv.slice(2),tiers=['1B','3B','4B','7B','8B','9B'];
if(args.length!==0&&(![2,4].includes(args.length)||args[0]!=='--tier'||!tiers.includes(args[1])||(args.length===4&&args[2]!=='--expected-assets'))){
  process.stderr.write('MODEL_VERIFY_ARGUMENT_INVALID\n');process.exit(2);
}
const expectedParent=process.env.CHLOQ_VERIFY_PARENT_PID;
if(expectedParent!==undefined&&(!/^[0-9]+$/.test(expectedParent)||Number(expectedParent)<=1||Number(expectedParent)!==process.ppid)){
 process.stderr.write('MODEL_VERIFY_OWNER_CHANGED\n');process.exit(2);
}
const selected=args[1],root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(fs.readFileSync(path.join(root,'backend','models.json'),'utf8'));
const assets=resolveModelAssets({registry,projectRoot:root});
if(args.length===4){
 const rows=[['runtime','-','-',assets.runtimePath,'-'],['models','-','-',assets.modelDir,'-']];
 for(const[tier,model]of Object.entries(assets.tiers))for(const[index,file]of model.files.entries())rows.push(['file',tier,index===0?'primary':'companion',file.path,file.sha256]);
 if(rows.map(row=>row.join('\t')).join('\n')!==args[3]){process.stderr.write('MODEL_ASSET_TUPLE_CHANGED\n');process.exit(2);}
}
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
async function verified(file,expected){
 let fd;
 try{
  const named=fs.lstatSync(file);
  if(!named.isFile()||named.isSymbolicLink()||named.nlink!==1)return false;
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
  const before=fs.fstatSync(fd);if(!same(named,before))return false;
  const header=Buffer.alloc(4);if(fs.readSync(fd,header,0,4,0)!==4||header.toString('ascii')!=='GGUF')return false;
  const hash=crypto.createHash('sha256');let bytes=0;
  for await(const chunk of fs.createReadStream(file,{fd,autoClose:false,start:0})){hash.update(chunk);bytes+=chunk.length;}
  return bytes===before.size&&same(before,fs.fstatSync(fd))&&same(before,fs.lstatSync(file))&&hash.digest('hex')===expected;
 }catch{return false;}finally{if(fd!==undefined)fs.closeSync(fd);}
}
if(selected&&!Object.hasOwn(assets.tiers,selected)){process.stderr.write('MODEL_TIER_UNAVAILABLE\n');process.exit(1);}
let failed=false;
for(const[tier,model]of Object.entries(assets.tiers)){
 if(selected&&tier!==selected)continue;
 for(const{path:file,relativePath:relative,sha256:expected}of model.files){
  if(!selected&&model.optional&&!fs.existsSync(file)){console.log(`${tier}: optional model not installed (${relative})`);continue;}
  const valid=await verified(file,expected);console.log(`${tier}: ${path.basename(file)} ${valid?'verified':'FAILED'}`);
  if(!valid)failed=true;
 }
}
if(failed)process.exitCode=1;
