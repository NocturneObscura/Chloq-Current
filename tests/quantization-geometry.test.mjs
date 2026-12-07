import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {quantizationGeometryArgs,geometryScopeStopped} from '../scripts/quantization_geometry.mjs';
test('geometry probe cannot quantize weights or accept arbitrary model paths',()=>{
  for(const type of ['Q2_K','IQ2_M','IQ1_M']){
    const args=quantizationGeometryArgs(type);
    assert.ok(args.includes('--dry-run'));assert.equal(args.at(-3),'/model.gguf');
    assert.equal(args.at(-1),'2');assert.equal(args.filter(x=>x.endsWith('.gguf')).length,1);
  }
  for(const type of ['Q4_K','COPY','/tmp/model.gguf','Q2_K --output /tmp/model',null])assert.throws(()=>quantizationGeometryArgs(type));
  const source=fs.readFileSync(new URL('../scripts/quantization_geometry.mjs',import.meta.url),'utf8');
  for(const invariant of ['MemoryMax=256M','MemorySwapMax=0','RuntimeMaxSec=20','--unshare-all','--remount-ro','capacityLedger.reserve','capacityLedger.release'])
    assert.ok(source.includes(invariant));
});
test('collected scopes count as stopped but ambiguous ownership fails closed',()=>{
  for(const status of [3,4])for(const stdout of ['inactive\n','failed\n','unknown\n'])
    assert.equal(geometryScopeStopped({status,stdout}),true);
  for(const result of [{status:0,stdout:'active'},{status:1,stdout:'inactive'},
    {status:null,stdout:'inactive'},{status:4,stdout:''},{status:3,stdout:'activating'}])
    assert.equal(geometryScopeStopped(result),false);
});
