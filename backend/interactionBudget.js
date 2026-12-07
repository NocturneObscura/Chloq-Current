import {resolveOutboundPermissions} from './outboundPolicy.js';
import {requestStopStatus} from './requestCancellation.js';
import {validateConversationHistory} from './conversationContext.js';
import crypto from 'node:crypto';

const failure=(code,status=409)=>Object.assign(new Error(code),{code,status});
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const validIdentity=id=>id&&typeof id==='object'&&!Array.isArray(id)
  &&Object.keys(id).length===2&&typeof id.handle==='string'&&typeof id.scope==='string'&&/^[a-f0-9]{64}$/.test(id.handle)&&/^[a-f0-9]{64}$/.test(id.scope);

function canonicalGraph(graph) {
  let nodes=0;
  const visit=(value,depth)=>{
    if(++nodes>1024||depth>16)throw failure('INVALID_INTERACTION_GRAPH',400);
    if(value===null||typeof value==='boolean')return value;
    if(typeof value==='number'&&Number.isFinite(value))return value;
    if(typeof value==='string'&&Buffer.byteLength(value)<=16384)return value;
    if(Array.isArray(value))return value.map(child=>visit(child,depth+1));
    if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>{
      if(Buffer.byteLength(key)>16384)throw failure('INVALID_INTERACTION_GRAPH',400);
      return [key,visit(value[key],depth+1)];
    }));
    throw failure('INVALID_INTERACTION_GRAPH',400);
  };
  if(!graph||typeof graph!=='object'||Array.isArray(graph))throw failure('INVALID_INTERACTION_GRAPH',400);
  const serialized=JSON.stringify(visit(graph,0));
  if(Buffer.byteLength(serialized)>16384)throw failure('INVALID_INTERACTION_GRAPH',400);
  return serialized;
}
const graphDigest=(key,graph)=>crypto.createHmac('sha256',key).update('CHLOQ_ISSUED_GRAPH_V1\0').update(canonicalGraph(graph)).digest();
const outputDigest=(key,id,output)=>crypto.createHmac('sha256',key)
  .update(`CHLOQ_WORKER_OUTPUT_V1\0${id}\0`).update(output,'utf16le').digest();

// Only the browser's existing worker projection, never raw request serialization.
function taskDigest(key,taskId,task) {
  const invalid=()=>{throw failure('INVALID_INTERACTION_TASK_DESCRIPTOR',400);};
  if(!task||typeof task!=='object'||Array.isArray(task))invalid();
  const {description,hub}=task,web=task.needs_web??null,reason=task.reasoning_type??'unknown',hint=task.hub_hint??null,
    complexity=task.complexity??null,model=task.selected_model===''?null:task.selected_model??null,optIn=task.allow9B??false;
  const bounded=value=>typeof value==='string'&&Buffer.byteLength(value)<=256;
  if(typeof description!=='string'||!description.trim()||Buffer.byteLength(description)>1048576
    ||!['local','cloud'].includes(hub)||(web!==null&&typeof web!=='boolean')||!bounded(reason)
    ||(hint!==null&&!bounded(hint))||(complexity!==null&&(!Number.isFinite(complexity)||complexity<0||complexity>100))
    ||(model!==null&&!bounded(model))||typeof optIn!=='boolean')invalid();
  return crypto.createHmac('sha256',key).update('CHLOQ_ISSUED_TASK_V1\0')
    .update(JSON.stringify([taskId,description,hub,web,reason,hint,complexity,model,optIn])).digest();
}

// Authority metadata and ephemeral keyed conversation commitments only.
// No raw conversation persistence. Native admission/ledger/cleanup remain in localRuntime.
export class InteractionBudgets {
  constructor({maxRecords=64,maxTasks=32,maxActive=8,maxGlobalActive=128}={}) {
    for(const [v,cap] of [[maxRecords,64],[maxTasks,32],[maxActive,8],[maxGlobalActive,128]])
      if(!Number.isInteger(v)||v<1||v>cap)throw failure('INVALID_INTERACTION_LIMIT',503);
    Object.assign(this,{maxRecords,maxTasks,maxActive,maxGlobalActive});
    this.records=new Map();this.active=0;this.closed=false;
    this.sweep=setInterval(()=>this.prune(),250);this.sweep.unref?.();
  }
  prune() {
    for(const [id,r] of this.records){
      const state=r.clock.status();
      if(state.error){r.stop(state.error);clearTimeout(r.timer);this.records.delete(id);}
    }
  }
  assertCapacity() {
    this.prune();
    if(this.closed||this.records.size>=this.maxRecords||this.active>=this.maxGlobalActive)
      throw failure('INTERACTION_CAPACITY',503);
  }
  create(clock,{privateMode=false,privacyToken=null,outboundPermissions}={}) {
    this.assertCapacity();
    if(!clock||typeof clock.status!=='function'||typeof privateMode!=='boolean'
      ||privateMode&&(typeof privacyToken!=='string'||!privacyToken))throw failure('INVALID_INTERACTION_BINDING',403);
    const initial=clock.status();if(initial.error)throw failure(initial.error,504);
    const identity=Object.freeze({handle:crypto.randomBytes(32).toString('hex'),scope:crypto.randomBytes(32).toString('hex')});
    const controller=new AbortController();
    const r={clock,identity,controller,privateMode,privacyDigest:privateMode?digest(privacyToken):null,
      outboundPermissions:resolveOutboundPermissions({outboundPermissions}),issued:null,claimed:new Set(),active:0,memoryReference:null,conversation:null,priorHistoryTasks:new Set(),graphs:new Map(),taskDescriptors:new Map(),imageTaskIds:null,
      finalAnswerTaskId:null,dependencies:new Map(),workerOutputs:new Map()};
    r.stop=code=>{if(!controller.signal.aborted)controller.abort(failure(code,requestStopStatus(code)));
      if(r.conversation){r.conversation.key.fill(0);r.conversation=null;}r.graphs.clear();r.taskDescriptors.clear();r.dependencies.clear();r.workerOutputs.clear();r.imageTaskIds?.clear();r.imageTaskIds=null;};
    r.status=()=>{
      const s=clock.status();if(s.error)r.stop(s.error);
      return controller.signal.aborted?{remainingMs:0,error:controller.signal.reason.code}:s;
    };
    r.check=()=>{const s=r.status();if(s.error)throw controller.signal.reason;};
    r.timer=setTimeout(()=>r.stop('REQUEST_DEADLINE_EXCEEDED'),Math.ceil(initial.remainingMs));r.timer.unref?.();
    this.records.set(identity.handle,r);
    const lease=this.attach(r);
    const release=lease.release;
    lease.release=()=>{
      release();
      if(!r.issued&&this.records.delete(identity.handle)){
        clearTimeout(r.timer);
        r.stop('INTERACTION_CANCELLED');
      }
    };
    lease.invalidateMemoryReference=()=>{
      if(r.memoryReference&&!r.status().error)r.stop('MEMORY_SNAPSHOT_STALE');
    };
    lease.bindMemoryReference=reference=>{
      r.check();
      if(r.privateMode)throw failure('INTERACTION_MEMORY_FORBIDDEN',403);
      if(r.issued)throw failure('INTERACTION_PLAN_ALREADY_USED');
      if(r.memoryReference)throw failure('INTERACTION_MEMORY_ALREADY_BOUND');
      if(!reference||typeof reference!=='object'||Array.isArray(reference)||Object.keys(reference).length!==1
        ||typeof reference.snapshotId!=='string'||!/^[a-f0-9]{64}$/.test(reference.snapshotId))
        throw failure('INVALID_INTERACTION_MEMORY',403);
      r.memoryReference=Object.freeze({snapshotId:reference.snapshotId});
    };
    lease.bindConversation=({prompt,history}={})=>{
      r.check();
      if(r.issued)throw failure('INTERACTION_PLAN_ALREADY_USED');
      if(r.conversation)throw failure('INTERACTION_CONTEXT_ALREADY_BOUND');
      if(typeof prompt!=='string'||!prompt.trim()||Buffer.byteLength(prompt)>1024*1024)
        throw failure('INVALID_INTERACTION_CONTEXT',400);
      const prior=validateConversationHistory(history),key=crypto.randomBytes(32);
      const commit=value=>crypto.createHmac('sha256',key).update(JSON.stringify(value.map(h=>[h.role,h.content]))).digest();
      let pending=null;
      try{pending=validateConversationHistory([...prior,{role:'user',content:prompt}]);}
      catch(error){if(error.code!=='CONVERSATION_HISTORY_LIMIT')throw error;}
      r.conversation={key,prior:commit(prior),pending:pending?commit(pending):null,priorEmpty:prior.length===0};
    };
    lease.publish=(ids,options={})=>{
      const {priorHistoryTaskIds=[],graphTasks=[],taskDescriptors,finalAnswerTaskId=null,dependencies}=options,descriptorMode=Object.hasOwn(options,'taskDescriptors'),imageMode=Object.hasOwn(options,'imageTaskIds');
      r.check();
      if(r.issued)throw failure('INTERACTION_PLAN_ALREADY_USED');
      if(!Array.isArray(ids)||!ids.length||ids.length>this.maxTasks||new Set(ids).size!==ids.length
        ||ids.some(id=>!Number.isInteger(id)||id<1||id>32))throw failure('INVALID_INTERACTION_TASKS',403);
      if(!Array.isArray(priorHistoryTaskIds)||new Set(priorHistoryTaskIds).size!==priorHistoryTaskIds.length
        ||priorHistoryTaskIds.some(id=>!ids.includes(id)))throw failure('INVALID_INTERACTION_CONTEXT_MODES',403);
      if(!Array.isArray(graphTasks)||graphTasks.length>ids.length||new Set(graphTasks.map(t=>t?.taskId)).size!==graphTasks.length
        ||graphTasks.some(t=>!t||typeof t!=='object'||Object.keys(t).length!==2||!Object.hasOwn(t,'graph')||!ids.includes(t.taskId))
        ||(graphTasks.length&&(!r.conversation||!r.conversation.priorEmpty)))throw failure('INVALID_INTERACTION_GRAPHS',403);
      if(descriptorMode&&(!r.conversation||!Array.isArray(taskDescriptors)||taskDescriptors.length+graphTasks.length!==ids.length
        ||new Set(taskDescriptors.map(t=>t?.taskId)).size!==taskDescriptors.length
        ||taskDescriptors.some(t=>!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).length!==2
          ||!Object.hasOwn(t,'descriptor')||!ids.includes(t.taskId)||graphTasks.some(g=>g.taskId===t.taskId))))
        throw failure('INVALID_INTERACTION_TASK_DESCRIPTORS',403);
      const imageIds=options.imageTaskIds;
      if(imageMode&&(!Array.isArray(imageIds)||imageIds.length>ids.length||new Set(imageIds).size!==imageIds.length
        ||imageIds.some(id=>!ids.includes(id)||graphTasks.some(g=>g.taskId===id))||(r.privateMode&&imageIds.length)))
        throw failure('INVALID_INTERACTION_IMAGE_TASKS',400);
      if(finalAnswerTaskId!==null&&(!descriptorMode||ids.length<2||ids.at(-1)!==finalAnswerTaskId
        ||r.privateMode||graphTasks.length||priorHistoryTaskIds.length||imageIds?.length
        ||!Array.isArray(dependencies)||dependencies.length!==ids.length
        ||ids.some((id,i)=>!Array.isArray(dependencies[i])||dependencies[i].length>i
          ||new Set(dependencies[i]).size!==dependencies[i].length
          ||dependencies[i].some(dep=>!ids.slice(0,i).includes(dep)))
        ||ids.slice(0,-1).some((id,i)=>dependencies.at(-1)[i]!==id)))
        throw failure('INVALID_INTERACTION_FINAL_TASK',400);
      const images=imageMode?new Set(imageIds):null;
      const descriptors=descriptorMode?new Map(taskDescriptors.map(t=>[t.taskId,taskDigest(r.conversation.key,t.taskId,t.descriptor)])):new Map();
      const graphs=new Map(graphTasks.map(t=>[t.taskId,graphDigest(r.conversation.key,t.graph)]));
      r.check();
      r.priorHistoryTasks=new Set(priorHistoryTaskIds);
      r.graphs=graphs;r.taskDescriptors=descriptors;r.imageTaskIds=images;
      r.finalAnswerTaskId=finalAnswerTaskId;
      if(finalAnswerTaskId!==null){
        r.dependencies=new Map(ids.map((id,i)=>[id,[...dependencies[i]]]));
        for(const id of ids.slice(0,-1))r.workerOutputs.set(id,null);
      }
      r.issued=new Set(ids);return identity;
    };
    return lease;
  }
  lookup(identity,{privateMode=false,privacyToken=null}={}) {
    if(!validIdentity(identity))throw failure('INVALID_INTERACTION',403);
    const r=this.records.get(identity.handle);
    if(!r||this.closed)throw failure('UNKNOWN_INTERACTION',403);
    if(!crypto.timingSafeEqual(Buffer.from(identity.scope,'hex'),Buffer.from(r.identity.scope,'hex')))
      throw failure('INTERACTION_SCOPE_MISMATCH',403);
    if(privateMode!==r.privateMode||(r.privateMode&&(typeof privacyToken!=='string'||digest(privacyToken)!==r.privacyDigest)))
      throw failure('INTERACTION_PRIVACY_MISMATCH',403);
    r.check();return r;
  }
  claim(identity,binding,taskId,conversationHistory,{requireStandalone=false,executionKind='task',graph,taskDescriptor,imagePresent,outboundPermissions,partialInput=''}={}) {
    const r=this.lookup(identity,binding);
    if(!r.issued)throw failure('INTERACTION_PLAN_PENDING');
    if(!r.issued.has(taskId))throw failure('INTERACTION_TASK_NOT_ISSUED',403);
    const finalAnswer=taskId===r.finalAnswerTaskId;
    if(r.conversation){
      const history=validateConversationHistory(conversationHistory),context=r.conversation;
      const priorOnly=r.privateMode||r.priorHistoryTasks.has(taskId);
      const candidate=crypto.createHmac('sha256',context.key).update(JSON.stringify(history.map(h=>[h.role,h.content]))).digest();
      // Only zero-prior ordinary calls retain the historical empty-history envelope.
      const legacyEmpty=!r.dependencies.has(taskId)&&!priorOnly&&context.priorEmpty&&history.length===0;
      const expected=priorOnly?context.prior:context.pending;
      if(!expected&&!legacyEmpty)throw failure('INTERACTION_CONTEXT_LIMIT',413);
      if(!legacyEmpty&&!crypto.timingSafeEqual(candidate,expected))throw failure('INTERACTION_CONTEXT_MISMATCH',403);
    }
    if(typeof requireStandalone!=='boolean')throw failure('INVALID_INTERACTION_CONTEXT_MODE',400);
    if(requireStandalone&&(!r.conversation||!r.conversation.priorEmpty))
      throw failure('INTERACTION_CONTEXT_UNSUPPORTED',400);
    if(!['task','graph','structured-tool'].includes(executionKind))throw failure('INVALID_INTERACTION_EXECUTION_KIND',400);
    const expected=r.graphs.get(taskId);
    if(expected||executionKind!=='task') {
      if(executionKind==='task')throw failure('INTERACTION_GRAPH_FAMILY_MISMATCH',403);
      if(!expected||!r.conversation)throw failure('INTERACTION_GRAPH_NOT_ISSUED',403);
      if(!crypto.timingSafeEqual(expected,graphDigest(r.conversation.key,graph)))throw failure('INTERACTION_GRAPH_MISMATCH',403);
    }
    const expectedTask=r.taskDescriptors.get(taskId);
    if(expectedTask&&!crypto.timingSafeEqual(expectedTask,taskDigest(r.conversation.key,taskId,taskDescriptor)))
      throw failure('INTERACTION_TASK_MISMATCH',403);
    if(r.imageTaskIds!==null){
      if(typeof imagePresent!=='boolean')throw failure('INVALID_INTERACTION_IMAGE_PRESENCE',400);
      if(r.imageTaskIds.has(taskId)!==imagePresent)throw failure('INTERACTION_IMAGE_MISMATCH',403);
    }
    resolveOutboundPermissions({outboundPermissions},r.outboundPermissions);
    if(r.claimed.has(taskId))throw failure('INTERACTION_TASK_ALREADY_USED');
    if(r.active>=this.maxActive||this.active>=this.maxGlobalActive)throw failure('INTERACTION_CAPACITY',503);
    if(r.dependencies.has(taskId)){
      const dependencies=r.dependencies.get(taskId);
      if(dependencies.some(id=>!r.workerOutputs.get(id)))throw failure('INTERACTION_DEPENDENCY_INCOMPLETE');
      let offset=0;
      for(const id of dependencies){
        const {length,hash}=r.workerOutputs.get(id);
        if(offset){
          if(partialInput.slice(offset,offset+2)!=='\n\n')throw failure('INTERACTION_DEPENDENCY_MISMATCH',403);
          offset+=2;
        }
        const value=partialInput.slice(offset,offset+length);
        if(value.length!==length||!crypto.timingSafeEqual(hash,outputDigest(r.conversation.key,id,value)))
          throw failure('INTERACTION_DEPENDENCY_MISMATCH',403);
        offset+=length;
      }
      if(offset!==partialInput.length)throw failure('INTERACTION_DEPENDENCY_MISMATCH',403);
      if(finalAnswer)r.workerOutputs.clear();
    }
    r.claimed.add(taskId);
    const lease=this.attach(r);
    lease.finalAnswer=finalAnswer;
    lease.soleTask=r.issued.size===1&&Boolean(r.conversation)&&r.taskDescriptors.has(taskId);
    lease.recordOutput=output=>{
      if(r.workerOutputs.get(taskId)!==null||typeof output!=='string'||!output.trim()||output.length>16384)return;
      r.check();
      r.workerOutputs.set(taskId,{length:output.length,hash:outputDigest(r.conversation.key,taskId,output)});
    };
    return lease;
  }
  attach(r) {
    r.check();r.active++;this.active++;
    let released=false;
    return {identity:r.identity,status:r.status,signal:r.controller.signal,
      get outboundPermissions(){return r.outboundPermissions;},get memoryReference(){return r.memoryReference;},get privateMode(){return r.privateMode;},
      get hasPriorConversation(){return r.conversation?!r.conversation.priorEmpty:null;},
      cancel:()=>r.stop('INTERACTION_CANCELLED'),
      release:()=>{if(!released){released=true;r.active--;this.active--;}}};
  }
  cancel(identity,binding) {this.lookup(identity,binding).stop('INTERACTION_CANCELLED');}
  close() {
    this.closed=true;clearInterval(this.sweep);
    for(const r of this.records.values()){r.stop('INTERACTION_CANCELLED');clearTimeout(r.timer);}
    this.records.clear();
  }
}
