import crypto from 'node:crypto';
import {hasPrivateMarker} from './privacyBoundary.js';

// Shared pure record/schema predicates. No filesystem, persistence or approval.
export const limits=Object.freeze({projects:16,notes:32,record:2048,project:65536,metadata:32768,total:2097152,tombstones:128,pending:32});
const slug=/^[a-z][a-z0-9_-]{0,47}$/;
const epoch=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const statuses={MEMORY_REQUEST_INVALID:400,MEMORY_PRIVATE_FORBIDDEN:403,MEMORY_REVISION_CONFLICT:409,
  MEMORY_NOTE_NOT_FOUND:404,MEMORY_RECORD_TOO_LARGE:413,MEMORY_QUOTA_EXCEEDED:413};
export class MemoryStoreError extends Error {
  constructor(code) {super(code);this.code=code;this.status=statuses[code]??503;}
}
export const fail=code=>{throw new MemoryStoreError(code);};
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,required,optional=[])=>record(value)&&required.every(key=>Object.hasOwn(value,key))
  &&Object.keys(value).every(key=>required.includes(key)||optional.includes(key));
export const bytes=value=>Buffer.byteLength(JSON.stringify(value),'utf8');
export const validProject=id=>typeof id==='string'&&slug.test(id);
const validSequence=n=>Number.isSafeInteger(n)&&n>0;
export function parsedIdentity(value,prefix='') {
  if(typeof value!=='string'||value.length>80)return null;
  const parts=value.slice(prefix.length).split(':');
  if(!value.startsWith(prefix)||parts.length!==2||!epoch.test(parts[0])||!/^[1-9]\d{0,15}$/.test(parts[1]))return null;
  const sequence=Number(parts[1]);return validSequence(sequence)?{epoch:parts[0],sequence}:null;
}
export function normalNote(input) {
  if(!keys(input,['text','source','approved'],['id'])||input.approved!==true
    ||!keys(input.source,['label','excerpt'],['reference','assertedSha256']))fail('MEMORY_REQUEST_INVALID');
  for(const text of [input.text,input.source.label,input.source.excerpt,input.source.reference,input.source.assertedSha256])
    if(hasPrivateMarker(text))fail('MEMORY_PRIVATE_FORBIDDEN');
  if(typeof input.text!=='string'||!input.text.trim()||typeof input.source.label!=='string'||!input.source.label.trim()
    ||typeof input.source.excerpt!=='string'||!input.source.excerpt.trim()
    ||(input.source.reference!==undefined&&typeof input.source.reference!=='string')
    ||(input.source.assertedSha256!==undefined&&(typeof input.source.assertedSha256!=='string'||!/^[a-f0-9]{64}$/.test(input.source.assertedSha256)))
    ||(input.id!==undefined&&!parsedIdentity(input.id,'n:')))fail('MEMORY_REQUEST_INVALID');
  if(Buffer.byteLength(input.text)>1024||Buffer.byteLength(input.source.excerpt)>1024
    ||Buffer.byteLength(input.source.label)>128||Buffer.byteLength(input.source.reference??'')>256||bytes(input)>limits.record)fail('MEMORY_RECORD_TOO_LARGE');
  return {text:input.text,approved:true,...(input.id===undefined?{}:{id:input.id}),source:{label:input.source.label,
    reference:input.source.reference??'',excerpt:input.source.excerpt,
    ...(input.source.assertedSha256===undefined?{}:{assertedSha256:input.source.assertedSha256})}};
}

function identityValid(value,metadata,prefix='') {
  const identity=parsedIdentity(value,prefix);
  return identity&&identity.epoch===metadata.storeId&&identity.sequence<metadata.nextSequence;
}
export function validMetadata(value) {
  if(!keys(value,['schemaVersion','storeId','nextSequence','tombstones'])||value.schemaVersion!==1
    ||typeof value.storeId!=='string'||!epoch.test(value.storeId)||!validSequence(value.nextSequence)||!Array.isArray(value.tombstones)
    ||value.tombstones.length>limits.tombstones)return false;
  return value.tombstones.every(t=>keys(t,['projectId','revision'],['noteId'])&&validProject(t.projectId)
    &&identityValid(t.revision,value)&&(t.noteId===undefined||identityValid(t.noteId,value,'n:')));
}
export function validateProject(value,id,metadata) {
  if(!keys(value,['schemaVersion','projectId','revision','enabled','notes'])||value.schemaVersion!==1||value.projectId!==id
    ||value.enabled!==true||!identityValid(value.revision,metadata)||!Array.isArray(value.notes)||value.notes.length>limits.notes)fail('MEMORY_STORAGE_CORRUPT');
  const ids=new Set(),sources=new Set(),projectSequence=parsedIdentity(value.revision).sequence;
  for(const note of value.notes) {
    if(!keys(note,['id','revision','text','source','approved','policy'])||note.approved!==true||note.policy!=='local_only'
      ||!identityValid(note.id,metadata,'n:')||!identityValid(note.revision,metadata)||parsedIdentity(note.revision).sequence>projectSequence
      ||parsedIdentity(note.id,'n:').sequence>parsedIdentity(note.revision).sequence
      ||!keys(note.source,['id','label','reference','excerpt','excerptSha256'],['assertedSha256'])
      ||note.source.id!=='s:'+note.revision||ids.has(note.id)||sources.has(note.source.id)||bytes(note)>limits.record)fail('MEMORY_STORAGE_CORRUPT');
    try{normalNote({id:note.id,text:note.text,approved:true,source:{label:note.source.label,reference:note.source.reference,excerpt:note.source.excerpt,
      ...(note.source.assertedSha256===undefined?{}:{assertedSha256:note.source.assertedSha256})}});}catch{fail('MEMORY_STORAGE_CORRUPT');}
    if(note.source.excerptSha256!==crypto.createHash('sha256').update(note.source.excerpt).digest('hex'))fail('MEMORY_STORAGE_CORRUPT');
    ids.add(note.id);sources.add(note.source.id);
  }
  return value;
}

// A supported preservation envelope is data, not producer authentication or
// fresh consent. Import must separately bind approval to captured raw bytes.
export function validateProjectPreservation(value,projectId) {
  if(!validProject(projectId)||!keys(value,['schemaVersion','kind','origin','project','sourceHadRecallOwner','notice'])
    ||value.schemaVersion!==1||value.kind!=='chloq-project-preservation'
    ||!keys(value.origin,['schemaVersion','storeId','nextSequence'])
    ||typeof value.sourceHadRecallOwner!=='boolean'||typeof value.notice!=='string'||Buffer.byteLength(value.notice)>1024
    ||!record(value.project)||bytes(value.project)+1>limits.project)fail('MEMORY_STORAGE_CORRUPT');
  const metadata={...value.origin,tombstones:[]};
  if(!validMetadata(metadata))fail('MEMORY_STORAGE_CORRUPT');
  validateProject(value.project,projectId,metadata);
  return value;
}
