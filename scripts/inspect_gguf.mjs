import fs from 'node:fs';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';

// Bounded metadata reads only; never loads or maps tensor payloads.
export function inspectGguf(file) {
  const fd=fs.openSync(file,'r');let position=0;
  const budget=16*1024*1024;
  try {
    const initial=fs.fstatSync(fd);
    if(!initial.isFile())throw new Error('GGUF must be a regular file');
    const read=n=>{
      if(!Number.isSafeInteger(n)||n<0||position+n>budget||position+n>initial.size)throw new Error('GGUF metadata read limit');
      const buffer=Buffer.alloc(n);
      if(fs.readSync(fd,buffer,0,n,position)!==n)throw new Error('Truncated GGUF');
      position+=n;return buffer;
    };
    const skip=n=>{
      if(!Number.isSafeInteger(n)||n<0||position+n>budget||position+n>initial.size)throw new Error('GGUF metadata read limit');
      position+=n;
    };
    const u32=()=>read(4).readUInt32LE();
    const u64=()=>{const value=read(8).readBigUInt64LE();if(value>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Oversized GGUF integer');return Number(value);};
    const string=(capture=true,limit=2*1024*1024)=>{
      const n=u64();if(n>limit)throw new Error('Oversized GGUF string');
      if(!capture){skip(n);return null;}
      return read(n).toString('utf8');
    };
    const widths={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8};
    const value=(type,capture=false,depth=0)=>{
      if(depth>4)throw new Error('GGUF nested-array limit');
      if(type===8)return string(capture);
      if(type===9){
        const subtype=u32(),n=u64();if(n>1000000)throw new Error('GGUF array limit');
        if(!Object.hasOwn(widths,subtype)&&![8,9].includes(subtype))throw new Error('Unsupported GGUF array type');
        if(Object.hasOwn(widths,subtype)&&subtype!==7)skip(n*widths[subtype]);
        else for(let i=0;i<n;i++)value(subtype,false,depth+1);
        return null;
      }
      if(!Object.hasOwn(widths,type))throw new Error('Unsupported GGUF value type');
      const b=read(widths[type]);
      if(type===7){if(b[0]>1)throw new Error('Invalid GGUF boolean');return capture?b[0]===1:null;}
      if(!capture)return null;
      if(type===10||type===11){const n=type===10?b.readBigUInt64LE():b.readBigInt64LE();
        if(n>BigInt(Number.MAX_SAFE_INTEGER)||n<BigInt(Number.MIN_SAFE_INTEGER))throw new Error('Oversized GGUF integer');return Number(n);}
      const methods={0:'readUInt8',1:'readInt8',2:'readUInt16LE',3:'readInt16LE',4:'readUInt32LE',5:'readInt32LE',6:'readFloatLE',12:'readDoubleLE'};
      const n=b[methods[type]]();if(!Number.isFinite(n))throw new Error('Nonfinite GGUF scalar');return n;
    };
    if(read(4).toString('ascii')!=='GGUF')throw new Error('Invalid GGUF magic');
    const version=u32();if(![2,3].includes(version))throw new Error('Unsupported GGUF version/endian');
    const tensorCount=u64(),metadataCount=u64();
    if(tensorCount>100000||metadataCount>10000)throw new Error('GGUF record limit');
    const metadata={};const keys=new Set();let templateSha256=null;
    for(let i=0;i<metadataCount;i++){
      const key=string(true,65535);
      if(!/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(key)||keys.has(key))throw new Error('Invalid/duplicate GGUF key');
      keys.add(key);const type=u32();
      const wanted=key==='general.architecture'||key==='general.alignment'||key==='general.file_type'
        || /\.(block_count|embedding_length|head_count|head_count_kv|key_length|value_length|sliding_window|context_length|expert_count|expert_used_count)$/.test(key);
      const template=key==='tokenizer.chat_template';
      const parsed=value(type,wanted||template);
      if(wanted)metadata[key]=parsed;
      if(template&&typeof parsed==='string')templateSha256=crypto.createHash('sha256').update(parsed).digest('hex');
    }
    const alignment=metadata['general.alignment']??32;
    if(!Number.isSafeInteger(alignment)||alignment<8||alignment%8!==0||alignment>4096)throw new Error('Invalid GGUF alignment');
    const tensors=[];const names=new Set();
    for(let i=0;i<tensorCount;i++){
      const name=string(true,64),n=u32();
      if(names.has(name)||!name||n<1||n>4)throw new Error('Invalid GGUF tensor');names.add(name);
      const dimensions=Array.from({length:n},u64);if(dimensions.some(d=>d<1))throw new Error('Invalid GGUF dimensions');
      const type=u32(),offset=u64();if(offset%alignment!==0)throw new Error('Invalid tensor alignment');
      tensors.push({name,dimensions,type,offset});
    }
    const payloadStart=Math.ceil(position/alignment)*alignment;
    if(payloadStart>initial.size||tensors.some(t=>t.offset>=initial.size-payloadStart))throw new Error('Tensor offset outside file');
    const final=fs.fstatSync(fd);
    if(initial.size!==final.size||initial.mtimeMs!==final.mtimeMs)throw new Error('GGUF changed during inspection');
    return {fileBytes:initial.size,version,tensorCount,metadataCount,metadataBytes:position,payloadStart,
      metadata,templateSha256,tensors,scope:'Metadata only; payload integrity, tensor byte extents, RSS and KV allocation not verified'};
  } finally {fs.closeSync(fd);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3)throw new Error('Usage: inspect_gguf.mjs FILE');
  const {tensors,...summary}=inspectGguf(process.argv[2]);
  console.log(JSON.stringify({...summary,tensorTypes:[...new Set(tensors.map(t=>t.type))]},null,2));
}
