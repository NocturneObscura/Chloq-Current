import {parsedIdentity} from '../../backend/projectMemorySchema.js';
import {filterApprovedMassRows} from './mass-filter.mjs';

const refused=code=>({status:'refused',code});
const hasKeys=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
function typedData(note,kind,keys){
  if(typeof note?.text!=='string'||typeof note.source?.id!=='string')return null;
  const id=parsedIdentity(note.id,'n:');
  const version=parsedIdentity(note.source.id,'s:');
  if(!id||!version||id.epoch!==version.epoch||id.sequence>version.sequence)return null;
  let value;
  try {value=JSON.parse(note.text);}catch{return null;}
  // Accept explicitly authored, compact structured data only. Round-trip
  // equality also refuses duplicate JSON keys instead of silently choosing one.
  if(!hasKeys(value,['kind',...keys])||value.kind!==kind||JSON.stringify(value)!==note.text)return null;
  return {value,revision:note.source.id.slice(2)};
}

// Internal experiment: both IDs must be explicitly selected in this
// interaction. The rule is its own approved note, never inferred from prose.
export function runSelectedMassFilter({snapshots,authority,rowNoteId,ruleNoteId}){
  return snapshots.withSelectedNoteData(authority,notes=>{
    if(notes.length!==2||rowNoteId===ruleNoteId)return refused('TYPED_SELECTION_REQUIRED');
    const rows=notes.find(note=>note.id===rowNoteId);
    const rule=notes.find(note=>note.id===ruleNoteId);
    if(!rows||!rule)return refused('TYPED_SELECTION_REQUIRED');
    const a=typedData(rows,'mass-rows-v1',['rows']);
    const b=typedData(rule,'mass-rule-v1',['lower','upper']);
    if(!a||!b)return refused('INVALID_TYPED_INPUT');
    // Map validated stored identities to the pure evaluator's opaque keys.
    const key=s=>s.replaceAll(':','_');
    const noteId=key(rows.id),noteRevision=key(a.revision),ruleRevision=key(b.revision);
    return filterApprovedMassRows({
      binding:{noteId,noteRevision,ruleRevision},
      note:{id:noteId,revision:noteRevision,rows:a.value.rows},
      rule:{revision:ruleRevision,lower:b.value.lower,upper:b.value.upper},
    });
  });
}
