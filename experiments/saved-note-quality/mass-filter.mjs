const record=(x,keys)=>x!==null && typeof x==='object' && !Array.isArray(x) &&
  Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const grams=x=>Number.isSafeInteger(x)&&x>=0;
const bound=x=>record(x,['grams','inclusive'])&&grams(x.grams)&&typeof x.inclusive==='boolean';
const name=x=>typeof x==='string'&&x.length>0&&x.length<=80&&x===x.trim()&&x===x.normalize('NFC')&&
  /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'-]*$/u.test(x);
const refuse=code=>({status:'refused',code});

// Offline experiment only. The caller supplies independently authenticated
// revision bindings; this pure function does not authenticate source data.
export function filterApprovedMassRows(input) {
  if(!record(input,['binding','note','rule']))return refuse('INVALID_TYPED_INPUT');
  const {binding,note,rule}=input;
  if(!record(binding,['noteId','noteRevision','ruleRevision'])||
    !record(note,['id','revision','rows'])||!record(rule,['revision','lower','upper'])||
    ![binding.noteId,binding.noteRevision,binding.ruleRevision,note.id,note.revision,rule.revision].every(id))
    return refuse('INVALID_TYPED_INPUT');
  if(binding.noteId!==note.id||binding.noteRevision!==note.revision||binding.ruleRevision!==rule.revision)
    return refuse('STALE_BINDING');
  if(!bound(rule.lower)||!bound(rule.upper)||rule.lower.grams>rule.upper.grams||
    !Array.isArray(note.rows)||note.rows.length>128)return refuse('INVALID_TYPED_INPUT');
  const seen=new Set();
  const names=[];
  for(const item of note.rows){
    if(!record(item,['name','grams'])||!name(item.name)||!grams(item.grams))return refuse('INVALID_TYPED_INPUT');
    const key=item.name.toLowerCase();
    if(seen.has(key))return refuse('INVALID_TYPED_INPUT');
    seen.add(key);
    const above=rule.lower.inclusive?item.grams>=rule.lower.grams:item.grams>rule.lower.grams;
    const below=rule.upper.inclusive?item.grams<=rule.upper.grams:item.grams<rule.upper.grams;
    if(above&&below)names.push(item.name);
  }
  return {status:'answered',names};
}
