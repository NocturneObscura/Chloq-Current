// Bounds received planning/execution history; no semantic selection or persistence.
export function validateConversationHistory(value) {
  if(value===undefined)return [];
  const invalid=()=>Object.assign(new Error('INVALID_CONVERSATION_HISTORY'),{code:'INVALID_CONVERSATION_HISTORY',status:400});
  const oversized=()=>Object.assign(new Error('CONVERSATION_HISTORY_LIMIT'),{code:'CONVERSATION_HISTORY_LIMIT',status:413});
  if(!Array.isArray(value))throw invalid();
  if(value.length>20)throw oversized();
  let bytes=0;const history=[];
  for(let i=0;i<value.length;i++){
    if(!Object.hasOwn(value,i))throw invalid();
    const turn=value[i];
    if(!turn||typeof turn!=='object'||Array.isArray(turn)||Object.keys(turn).length!==2
      ||!Object.hasOwn(turn,'role')||!Object.hasOwn(turn,'content')
      ||!['user','assistant'].includes(turn.role)||typeof turn.content!=='string')throw invalid();
    bytes+=Buffer.byteLength(turn.content,'utf8');if(bytes>16384)throw oversized();
    history.push({role:turn.role,content:turn.content});
  }
  return history;
}

// Dependency outputs are whole inputs, never provider-specific prefixes.
export function validateDependencyContext(value) {
  if(value==null)return '';
  if(typeof value!=='string')throw Object.assign(new Error('INVALID_DEPENDENCY_CONTEXT'),{code:'INVALID_DEPENDENCY_CONTEXT',status:400});
  if(Buffer.byteLength(value,'utf8')>16384)throw Object.assign(new Error('DEPENDENCY_CONTEXT_LIMIT'),{code:'DEPENDENCY_CONTEXT_LIMIT',status:413});
  return value;
}
