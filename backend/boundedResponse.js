export async function readBoundedText(response, maxBytes = 2 * 1024 * 1024, {signal} = {}) {
  signal?.throwIfAborted();
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > 8 * 1024 * 1024) throw new Error('INVALID_RESPONSE_LIMIT');
  const length = response.headers?.get?.('content-length');
  if (length && Number(length) > maxBytes) { response.body?.cancel?.()?.catch(()=>{}); throw new Error('RESPONSE_SIZE_LIMIT'); }
  if (!response.body?.getReader) {
    if (response.body === null) return '';
    throw new Error('BOUNDED_RESPONSE_STREAM_UNAVAILABLE');
  }
  // A byte limit alone does not bound the array/object overhead of millions of
  // one-byte chunks. Keep one fixed buffer instead of retaining each chunk.
  const buffer = Buffer.allocUnsafe(maxBytes), reader = response.body.getReader(); let bytes = 0;
  const read=()=>!signal?reader.read():new Promise((resolve,reject)=>{
    // Each read owns one listener, removed on settlement. Racing every chunk
    // against one never-settled abort promise retains a reaction per chunk.
    let settled=false;
    const finish=(callback,value)=>{
      if(settled)return;settled=true;
      signal.removeEventListener('abort',cancel);callback(value);
    };
    const cancel=()=>{
      reader.cancel(signal.reason).catch(()=>{});
      finish(reject,signal.reason || new Error('Response cancelled'));
    };
    signal.addEventListener('abort',cancel,{once:true});
    if(signal.aborted){cancel();return;}
    reader.read().then(value=>finish(resolve,value),error=>finish(reject,error));
  });
  try {
    while (true) {
      const {done,value} = await read();
      signal?.throwIfAborted();if (done) break;
      if (bytes + value.byteLength > maxBytes) { reader.cancel().catch(()=>{}); throw new Error('RESPONSE_SIZE_LIMIT'); }
      buffer.set(value,bytes);bytes += value.byteLength;
    }
    return buffer.subarray(0,bytes).toString('utf8');
  } finally { reader.releaseLock(); }
}

export async function readBoundedJson(response,maxBytes=2*1024*1024,options={}) {
  const text=await readBoundedText(response,maxBytes,options);
  try{return JSON.parse(text);}catch{throw new Error('INVALID_RESPONSE_JSON');}
}
