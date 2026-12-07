import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createProjectMemoryStore} from '../backend/projectMemoryStore.js';
import {preserveProject} from '../backend/projectMemoryExport.js';

const run=args=>spawnSync(process.execPath,['scripts/import_project_memory.mjs',...args],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000});
async function fixture(t){
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-import-cli-'));t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const root=path.join(temporary,'source'),store=createProjectMemoryStore({rootDir:root});await store.put('harbor-demo',{text:'PUBLIC_CLI_FACT',approved:true,source:{label:'Public CLI source',excerpt:'PUBLIC_CLI_FACT'}},null);
  const preserved=path.join(temporary,'preserved');await preserveProject({sourceDir:root,projectId:'harbor-demo',destinationDir:preserved});
  const input=path.join(preserved,'preserved-project.json'),sha=crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex'),destination=path.join(temporary,'imported');
  return {temporary,input,sha,destination,base:['--input',input,'--project','harbor-demo','--destination-dir',destination]};
}
test('CLI requires separately supplied exact hash and fresh historical consent; it never self-approves a file',async t=>{
  const f=await fixture(t),help=run(['--help']);assert.equal(help.status,0);assert.match(help.stdout,/reintroduce facts corrected or deleted/);
  for(const args of [f.base,[...f.base,'--approve-historical-copy'],[...f.base,'--approved-sha256',f.sha]]){
    const refused=run(args);assert.equal(refused.status,1,refused.stderr);assert.equal(JSON.parse(refused.stdout).code,'MEMORY_IMPORT_APPROVAL_REQUIRED');assert.equal(fs.existsSync(f.destination),false);assert.ok(!refused.stdout.includes(f.input));
  }
  const wrong=run([...f.base,'--approved-sha256','0'.repeat(64),'--approve-historical-copy']);assert.equal(wrong.status,1);assert.equal(JSON.parse(wrong.stdout).code,'MEMORY_IMPORT_APPROVAL_MISMATCH');
  const result=run([...f.base,'--approved-sha256',f.sha,'--approve-historical-copy']);assert.equal(result.status,0,result.stderr);
  const receipt=JSON.parse(result.stdout);assert.equal(receipt.status,'IMPORTED');assert.equal(receipt.activated,false);assert.equal(receipt.sourceRepaired,false);assert.ok(!result.stdout.includes('PUBLIC_CLI_FACT'));assert.ok(!result.stdout.includes(f.temporary));
  const project=await createProjectMemoryStore({rootDir:path.join(f.destination,'records')}).list('harbor-demo');assert.equal(project.notes[0].text,'PUBLIC_CLI_FACT');
});

test('CLI rejects unknown and duplicate arguments with fixed content-free output',async t=>{
  const f=await fixture(t);
  for(const extra of [['__proto__','PUBLIC_VALUE'],['--input',f.input],['--approve-historical-copy','--approve-historical-copy'],['--approved-sha256']]){
    const result=run([...f.base,...extra]);assert.equal(result.status,1);assert.equal(JSON.parse(result.stdout).code,'MEMORY_IMPORT_ARGUMENTS');assert.ok(!result.stdout.includes(f.input));assert.equal(fs.existsSync(f.destination),false);
  }
});
