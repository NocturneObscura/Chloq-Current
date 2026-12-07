import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {inspectGguf} from '../scripts/inspect_gguf.mjs';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;};
const str=s=>Buffer.concat([u64(Buffer.byteLength(s)),Buffer.from(s)]);
const kv=(k,type,v)=>Buffer.concat([str(k),u32(type),v]);
function fixture(extra=[]) {
  const fields=[kv('general.architecture',8,str('llama')),kv('llama.block_count',4,u32(2)),
    kv('tokenizer.chat_template',8,str('SYNTHETIC_TEMPLATE')),...extra];
  const header=Buffer.concat([Buffer.from('GGUF'),u32(3),u64(1),u64(fields.length),...fields,
    str('weight'),u32(1),u64(32),u32(0),u64(0)]);
  return Buffer.concat([header,Buffer.alloc((32-header.length%32)%32),Buffer.alloc(128)]);
}
test('bounded GGUF inspector extracts geometry and hashes template without returning it',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-gguf-'));
  try {
    const file=path.join(directory,'fixture.gguf');fs.writeFileSync(file,fixture([
      kv('llama.expert_count',4,u32(32)),kv('llama.expert_used_count',4,u32(8))]));
    const result=inspectGguf(file);
    assert.equal(result.metadata['llama.block_count'],2);assert.equal(result.tensorCount,1);
    assert.equal(result.metadata['llama.expert_count'],32);assert.equal(result.metadata['llama.expert_used_count'],8);
    assert.match(result.templateSha256,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(result).includes('SYNTHETIC_TEMPLATE'));
    for(const buffer of [Buffer.from('bad'),fixture([kv('general.architecture',8,str('llama'))]),
      fixture([kv('general.alignment',4,u32(7))]),fixture([kv('bad',99,Buffer.alloc(0))]),
      fixture([kv('flag',7,Buffer.from([2]))]),
      fixture([kv('empty_array',9,Buffer.concat([u32(99),u64(0)]))]),
      fixture([kv('large_array',9,Buffer.concat([u32(4),u64(1000001)]))]),
      fixture([kv('oversized_string',8,u64(2*1024*1024+1))])]) {
      fs.writeFileSync(file,buffer);assert.throws(()=>inspectGguf(file));
    }
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
