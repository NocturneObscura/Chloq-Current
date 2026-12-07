import {createProjectMemoryStore,MemoryStoreError} from './projectMemoryStore.js';
import {validateProjectMemoryCommand,MemoryCommandError} from './projectMemoryPrivacy.js';
import {formatProjectMemoryReference,projectMemoryExecutionNote} from './projectMemoryContext.js';

const storeCodes=new Set(['MEMORY_REQUEST_INVALID','MEMORY_PRIVATE_FORBIDDEN','MEMORY_REVISION_CONFLICT',
  'MEMORY_NOTE_NOT_FOUND','MEMORY_RECORD_TOO_LARGE','MEMORY_QUOTA_EXCEEDED','MEMORY_STORE_BUSY',
  'MEMORY_STORAGE_UNSAFE','MEMORY_STORAGE_CORRUPT','MEMORY_STORAGE_UNAVAILABLE',
  'MEMORY_RECOVERY_REQUIRED','MEMORY_COMMIT_UNCERTAIN']);
export function createProjectMemoryCommands({getStore}={}) {
  let defaultStore;
  const obtain=getStore??(()=>defaultStore??=createProjectMemoryStore());
  return async function executeMemoryCommand(action,payload) {
    try {
      const command=validateProjectMemoryCommand(action,payload);
      // All structural/privacy/consent checks happen before this lazy factory.
      const store=obtain();
      if(action==='catalog') {
        const result={ok:true,projects:await store.listProjects()};
        if(Buffer.byteLength(JSON.stringify(result),'utf8')>1024)throw new MemoryStoreError('MEMORY_STORAGE_UNAVAILABLE');
        return result;
      }
      let project;
      if(action==='list')project=await store.list(command.projectId);
      else if(action==='save')project=await store.put(command.projectId,command.note,command.expectedRevision);
      else if(action==='delete')project=await store.remove(command.projectId,command.noteId,command.expectedRevision);
      else project=await store.disable(command.projectId,command.expectedRevision);
      const selectionSizing=project.enabled?{maxContextBytes:1024,
        baseBytes:Buffer.byteLength(formatProjectMemoryReference({...project,notes:[]}),'utf8'),
        notes:project.notes.map(note=>({id:note.id,bytes:Buffer.byteLength(JSON.stringify(projectMemoryExecutionNote(note)),'utf8')}))}:null;
      return {ok:true,project,selectionSizing};
    } catch(error) {
      if(error instanceof MemoryCommandError)throw error;
      if(error instanceof MemoryStoreError&&storeCodes.has(error.code))throw new MemoryStoreError(error.code);
      throw new MemoryStoreError('MEMORY_STORAGE_UNAVAILABLE');
    }
  };
}
