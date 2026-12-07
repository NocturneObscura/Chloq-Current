import {resolvePrivacy,hasPrivateMarker,isPrivateExecution} from './privacyBoundary.js';

const codes={MEMORY_REQUEST_INVALID:400,MEMORY_PRIVATE_FORBIDDEN:403,
  MEMORY_PAYLOAD_TOO_LARGE:413,MEMORY_RECORD_TOO_LARGE:413};
export class MemoryCommandError extends Error {
  constructor(code) {super(code);this.code=code;this.status=codes[code]??503;}
}
const fail=code=>{throw new MemoryCommandError(code);};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exactKeys=(value,required,optional=[])=>object(value)&&required.every(key=>Object.hasOwn(value,key))
  &&Object.keys(value).every(key=>required.includes(key)||optional.includes(key));
const identity=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}:[1-9]\d{0,15}$/;
const validRevision=value=>typeof value==='string'&&value.length<=80&&identity.test(value)
  &&Number.isSafeInteger(Number(value.split(':')[1]));

// Pure ingress: no storage, filesystem, hashing, telemetry or provider imports.
export function validateProjectMemoryCommand(action,payload) {
  if(isPrivateExecution())fail('MEMORY_PRIVATE_FORBIDDEN');
  if(!['catalog','list','save','delete','disable'].includes(action))fail('MEMORY_REQUEST_INVALID');
  const required=action==='catalog'?['enabled']:['projectId','enabled',...(action==='list'?[]:['expectedRevision']),
    ...(action==='save'?['note']:[]),...(action==='delete'?['noteId']:[])];
  if(!exactKeys(payload,required,['privateMode','privacyToken']))fail('MEMORY_REQUEST_INVALID');
  if(payload.privateMode!=null&&typeof payload.privateMode!=='boolean')fail('MEMORY_REQUEST_INVALID');
  if(payload.privacyToken!=null&&(typeof payload.privacyToken!=='string'||payload.privacyToken.length>256))fail('MEMORY_REQUEST_INVALID');
  if(action==='save'&&(!exactKeys(payload.note,['text','source','approved'],['id'])
    ||!exactKeys(payload.note.source,['label','excerpt'],['reference','assertedSha256'])))fail('MEMORY_REQUEST_INVALID');
  let serialized;
  try{serialized=JSON.stringify(payload);}catch{fail('MEMORY_REQUEST_INVALID');}
  if(Buffer.byteLength(serialized)>8192)fail('MEMORY_PAYLOAD_TOO_LARGE');
  try{if(resolvePrivacy(payload))fail('MEMORY_PRIVATE_FORBIDDEN');}
  catch(error){if(error instanceof MemoryCommandError)throw error;fail(error.status===400?'MEMORY_REQUEST_INVALID':'MEMORY_PRIVATE_FORBIDDEN');}
  if(action==='catalog') {
    if(payload.enabled!==true)fail('MEMORY_REQUEST_INVALID');
    return structuredClone(payload);
  }
  const strings=[payload.projectId,payload.expectedRevision,payload.noteId];
  if(action==='save')strings.push(payload.note.text,payload.note.id,...Object.values(payload.note.source));
  if(strings.some(hasPrivateMarker))fail('MEMORY_PRIVATE_FORBIDDEN');
  if(payload.enabled!==true||typeof payload.projectId!=='string'||!/^[a-z][a-z0-9_-]{0,47}$/.test(payload.projectId)
    ||(action!=='list'&&payload.expectedRevision!==null&&!validRevision(payload.expectedRevision))
    ||(action==='delete'&&(typeof payload.noteId!=='string'||!payload.noteId.startsWith('n:')||!validRevision(payload.noteId.slice(2)))))fail('MEMORY_REQUEST_INVALID');
  if(action==='save') {
    const {note}=payload,{source}=note;
    if(note.approved!==true||typeof note.text!=='string'||!note.text.trim()
      ||typeof source.label!=='string'||!source.label.trim()||typeof source.excerpt!=='string'||!source.excerpt.trim()
      ||(source.reference!==undefined&&typeof source.reference!=='string')
      ||(source.assertedSha256!==undefined&&(typeof source.assertedSha256!=='string'||!/^[a-f0-9]{64}$/.test(source.assertedSha256)))
      ||(note.id!==undefined&&(typeof note.id!=='string'||!note.id.startsWith('n:')||!validRevision(note.id.slice(2)))))fail('MEMORY_REQUEST_INVALID');
    if(Buffer.byteLength(note.text)>1024||Buffer.byteLength(source.excerpt)>1024||Buffer.byteLength(source.label)>128
      ||Buffer.byteLength(source.reference??'')>256||Buffer.byteLength(JSON.stringify(note))>2048)fail('MEMORY_RECORD_TOO_LARGE');
  }
  return structuredClone(payload);
}
