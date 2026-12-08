import {parsedIdentity} from './projectMemorySchema.js';

const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)
  &&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const token=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(x);
const rowId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const tags=x=>Array.isArray(x)&&x.length<=16&&x.every(token)&&new Set(x).size===x.length;
const bound=x=>x===null||(exact(x,['value','inclusive'])
  &&Number.isSafeInteger(x.value)&&typeof x.inclusive==='boolean');
const refused=code=>({status:'refused',code});
const invalid=()=>refused('INVALID_TYPED_INPUT');
const signature=x=>JSON.stringify([
  x.lower&&[x.lower.value,x.lower.inclusive],x.upper&&[x.upper.value,x.upper.inclusive],
  [...x.excludeTags].sort(),
]);

// Qualifies only explicitly authored integer quantities. Never parses prose or converts units.
export function evaluateQuantityPolicy(data,policy) {
  if(!exact(data,['kind','unit','rows'])||data.kind!=='quantity-rows-v1'||!token(data.unit)
    ||!exact(policy,['kind','unit','rules'])||policy.kind!=='quantity-policy-v1'||!token(policy.unit)
    ||!Array.isArray(data.rows)||data.rows.length>128
    ||!Array.isArray(policy.rules)||!policy.rules.length||policy.rules.length>8)return invalid();
  const seen=new Set();
  for(const x of data.rows){
    if(!exact(x,['id','value','tags'])||!rowId(x.id)||!Number.isSafeInteger(x.value)||!tags(x.tags))return invalid();
    const key=x.id.toLowerCase();
    if(seen.has(key))return invalid();
    seen.add(key);
  }
  for(const r of policy.rules){
    if(!exact(r,['lower','upper','excludeTags'])||!bound(r.lower)||!bound(r.upper)||!tags(r.excludeTags)
      ||(r.lower&&r.upper&&r.lower.value>r.upper.value))return invalid();
  }
  if(data.unit!==policy.unit)return refused('TYPED_UNIT_MISMATCH');
  const primary=policy.rules[0], selected=signature(primary);
  if(policy.rules.some(r=>signature(r)!==selected))return refused('TYPED_RULE_CONFLICT');
  const {lower,upper,excludeTags}=primary;
  const excluded=new Set(excludeTags);
  const ids=data.rows.filter(({value,tags})=>
    (!lower||value>lower.value||(lower.inclusive&&value===lower.value))&&
    (!upper||value<upper.value||(upper.inclusive&&value===upper.value))&&
    !tags.some(tag=>excluded.has(tag))
  ).map(x=>x.id);
  return {status:'answered',ids};
}

function parseApproved(note){
  if(typeof note?.text!=='string'||typeof note?.source?.id!=='string')return null;
  const id=parsedIdentity(note.id,'n:');
  const source=parsedIdentity(note.source.id,'s:');
  if(!id||!source||id.epoch!==source.epoch||id.sequence>source.sequence)return null;
  try{
    const value=JSON.parse(note.text);
    // Reject duplicate keys and other ambiguous text, not silently last-wins.
    return JSON.stringify(value)===note.text?value:null;
  }catch{return null;}
}

// The existing manager owns revision checks, approval, Local Only, and the recall lease.
export function runSelectedQuantityFilter({snapshots,authority,rowNoteId,ruleNoteId}){
  return snapshots.withSelectedNoteData(authority,notes=>{
    if(notes.length!==2||rowNoteId===ruleNoteId)return refused('TYPED_SELECTION_REQUIRED');
    const rows=notes.find(n=>n.id===rowNoteId),policy=notes.find(n=>n.id===ruleNoteId);
    if(!rows||!policy)return refused('TYPED_SELECTION_REQUIRED');
    return evaluateQuantityPolicy(parseApproved(rows),parseApproved(policy));
  });
}
