// Geometry-only analytical cache size. Not runtime peak RSS or admission evidence.
export function analyticalKvBytes(metadata,contextTokens,cache='f16') {
  if(!metadata||!Number.isSafeInteger(contextTokens)||contextTokens<1||contextTokens>65536
    || !['f16','q8_0'].includes(cache)) return {status:'unavailable',reason:'invalid_input'};
  const architecture=metadata['general.architecture'];
  // Do not pretend recurrent, sliding-window or hybrid architectures are dense.
  if(!['qwen3','llama'].includes(architecture))return {status:'unavailable',reason:'architecture_requires_runtime_allocation'};
  if(Object.keys(metadata).some(key=>key.endsWith('.sliding_window')))return {status:'unavailable',reason:'sliding_window_requires_runtime_allocation'};
  const get=key=>metadata[`${architecture}.${key}`];
  const layers=get('block_count'),heads=get('attention.head_count'),kvHeads=get('attention.head_count_kv'),embedding=get('embedding_length');
  const k=get('attention.key_length')??embedding/heads,v=get('attention.value_length')??embedding/heads;
  if(![layers,heads,kvHeads,embedding,k,v].every(n=>Number.isSafeInteger(n)&&n>0)
    || kvHeads>heads||heads%kvHeads!==0) return {status:'unavailable',reason:'invalid_geometry'};
  if(cache==='q8_0'&&(k%32!==0||v%32!==0))return {status:'unavailable',reason:'unsupported_quantized_row_geometry'};
  const perElement=cache==='f16'?2:34/32;
  const bytes=layers*kvHeads*(k+v)*contextTokens*perElement;
  if(!Number.isSafeInteger(bytes))return {status:'unavailable',reason:'size_overflow'};
  return {status:'analytical',bytes,miB:bytes/1048576,contextTokens,cache,layers,kvHeads,keyLength:k,valueLength:v,
    scope:'Full dense KV elements only; excludes padding, buffers, weights, runtime behavior and quality effects'};
}
