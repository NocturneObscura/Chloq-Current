import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectMemoryController} from '../frontend/projectMemory.js';

const note={text:'Public fictional port is 4317.',approved:true,source:{label:'Public brief',excerpt:'Public fictional port is 4317.'}};
const project=(id='harbor-demo',revision='12345678-1234-4234-8234-123456789abc:1',notes=[])=>({projectId:id,enabled:revision!==null,revision,notes});
const success=p=>({ok:true,project:p});
const savedNote={...note,id:'n:12345678-1234-4234-8234-123456789abc:1',revision:'12345678-1234-4234-8234-123456789abc:1',policy:'local_only',source:{...note.source,id:'s:12345678-1234-4234-8234-123456789abc:1',reference:'fixture:brief',excerptSha256:'a'.repeat(64)}};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

test('selected-project invalidation runs synchronously before each accepted mutation transport',async()=>{
  const events=[];
  const controller=createProjectMemoryController({beforeMutation:id=>events.push('invalidate:'+id),request:async(action)=>{
    events.push(action);return success(project('harbor-demo',undefined,[savedNote]));
  }});
  controller.setProject('harbor-demo');await controller.open();
  await controller.save(note);await controller.remove(savedNote.id);await controller.forgetProject();
  assert.deepEqual(events,['list','invalidate:harbor-demo','save','invalidate:harbor-demo','delete','invalidate:harbor-demo','disable']);
  const before=events.length;controller.setPrivacy({privateMode:true});await controller.save(note);assert.equal(events.length,before);
});

test('controller starts closed with no retrieval and explicit opening fetches selected normal project',async()=>{
  const calls=[];const controller=createProjectMemoryController({request:async(...args)=>{calls.push(args);return success(project('harbor-demo',null));}});
  assert.equal(calls.length,0);assert.equal(controller.snapshot().enabled,false);
  controller.setProject('harbor-demo');assert.equal(calls.length,0);
  await controller.open();assert.equal(calls.length,1);
  assert.equal(calls[0][0],'list');assert.equal(calls[0][1].projectId,'harbor-demo');assert.equal(calls[0][1].enabled,true);
  assert.equal(controller.snapshot().enabled,true);assert.equal(controller.snapshot().notes.length,0);
});

test('save acknowledgement and current revision wait for durable server success',async()=>{
  const pending=deferred(),states=[],calls=[];
  const controller=createProjectMemoryController({render:state=>states.push(state),request:async(action,body)=>{
    calls.push({action,body});return action==='list'?success(project('harbor-demo',null)):pending.promise;
  }});
  controller.setProject('harbor-demo');await controller.open();const saving=controller.save(note);
  assert.equal(controller.snapshot().busy,true);assert.notEqual(controller.snapshot().status,'saved');assert.equal(controller.snapshot().revision,null);
  pending.resolve(success(project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote])));assert.equal(await saving,true);
  assert.equal(controller.snapshot().status,'saved');assert.equal(controller.snapshot().revision,'12345678-1234-4234-8234-123456789abc:1');
  assert.equal(controller.snapshot().notes[0].text,note.text);assert.equal(calls[1].body.expectedRevision,null);
  assert.ok(states.some(state=>state.busy));
});

test('project switch aborts pending transport and ignores its late records',async()=>{
  const pending=deferred(),calls=[];
  const controller=createProjectMemoryController({request:(action,body,options)=>{calls.push({action,body,options});return pending.promise;}});
  controller.setProject('harbor-demo');const loading=controller.open();controller.setProject('other-demo');
  assert.equal(calls[0].options.signal.aborted,true);
  pending.resolve(success(project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote])));await loading;
  const state=controller.snapshot();assert.equal(state.projectId,'other-demo');assert.equal(state.enabled,false);assert.deepEqual(state.notes,[]);
  assert.equal(calls.length,1);
});

test('private transition clears records, aborts save and suppresses a late normal acknowledgement',async()=>{
  const pending=deferred(),calls=[];
  const controller=createProjectMemoryController({request:(action,body,options)=>{calls.push({action,body,options});return action==='list'?Promise.resolve(success(project('harbor-demo',null))):pending.promise;}});
  controller.setProject('harbor-demo');await controller.open();const saving=controller.save(note);
  controller.setPrivacy({privateMode:true,privacyToken:'PUBLIC_TOKEN_SENTINEL'});
  assert.equal(calls[1].options.signal.aborted,true);pending.resolve(success(project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote])));await saving;
  assert.equal(controller.snapshot().privateMode,true);assert.equal(controller.snapshot().enabled,false);assert.deepEqual(controller.snapshot().notes,[]);
  assert.notEqual(controller.snapshot().status,'saved');assert.equal(JSON.stringify(controller.snapshot()).includes('PUBLIC_TOKEN_SENTINEL'),false);
  await controller.open();await controller.save(note);await controller.remove('n:12345678-1234-4234-8234-123456789abc:1');await controller.forgetProject();
  assert.equal(calls.length,2);
  controller.setPrivacy({privateMode:false});assert.equal(controller.snapshot().enabled,false);assert.equal(calls.length,2);
});

test('failed/conflicting saves preserve prior records and do not retry or show saved',async()=>{
  const calls=[];const controller=createProjectMemoryController({request:async(action,body)=>{
    calls.push({action,body});return action==='list'?success(project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote])):{ok:false,error:'MEMORY_REVISION_CONFLICT'};
  }});
  controller.setProject('harbor-demo');await controller.open();assert.equal(await controller.save({...note,id:savedNote.id}),false);
  assert.equal(calls.length,2);assert.equal(calls[1].body.expectedRevision,'12345678-1234-4234-8234-123456789abc:1');
  assert.equal(controller.snapshot().error,'MEMORY_REVISION_CONFLICT');assert.equal(controller.snapshot().notes[0].text,note.text);
  assert.notEqual(controller.snapshot().status,'saved');
});

test('close hides records without a destructive command; explicit forget uses exact revision',async()=>{
  const calls=[];const controller=createProjectMemoryController({request:async(action,body)=>{calls.push({action,body});
    return success(action==='disable'?project('harbor-demo',null):project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote]));}});
  controller.setProject('harbor-demo');await controller.open();controller.close();assert.equal(calls.length,1);assert.deepEqual(controller.snapshot().notes,[]);
  await controller.open();assert.equal(await controller.forgetProject(),true);
  assert.equal(calls.at(-1).action,'disable');assert.equal(calls.at(-1).body.expectedRevision,'12345678-1234-4234-8234-123456789abc:1');assert.equal(controller.snapshot().status,'forgotten');
});

test('pending operations cannot be duplicated and closed/private commands never dispatch',async()=>{
  const pending=deferred(),calls=[];const controller=createProjectMemoryController({request:(...args)=>{calls.push(args);return pending.promise;}});
  controller.setProject('harbor-demo');await controller.save(note);assert.equal(calls.length,0);
  const loading=controller.open();await controller.reload();await controller.save(note);assert.equal(calls.length,1);
  controller.close();pending.resolve(success(project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote])));await loading;
  assert.equal(controller.snapshot().enabled,false);assert.deepEqual(controller.snapshot().notes,[]);
});

test('malformed or cross-project responses cannot become a save acknowledgement',async()=>{
  for(const result of [{ok:true},{ok:true,project:project('wrong-project')},{ok:false,error:'PUBLIC_SECRET_PATH'}]) {
    const controller=createProjectMemoryController({request:async action=>action==='list'?success(project('harbor-demo',null)):result});
    controller.setProject('harbor-demo');await controller.open();assert.equal(await controller.save(note),false);
    assert.notEqual(controller.snapshot().status,'saved');assert.equal(JSON.stringify(controller.snapshot()).includes('PUBLIC_SECRET_PATH'),false);
  }
});

test('private markers and unapproved notes are refused by the controller without dispatch',async()=>{
  const calls=[];const controller=createProjectMemoryController({request:async(...args)=>{calls.push(args);return success(project('harbor-demo',null));}});
  controller.setProject('harbor-demo');await controller.open();
  await controller.save({...note,approved:false});await controller.save({...note,source:{...note.source,excerpt:'Public\n#PRIVATE source'}});
  assert.equal(calls.length,1);assert.notEqual(controller.snapshot().status,'saved');
});

test('deletion uses the selected project/current revision and adopts only returned current records',async()=>{
  const calls=[];const controller=createProjectMemoryController({request:async(action,body)=>{calls.push({action,body});
    return success(action==='list'?project('harbor-demo','12345678-1234-4234-8234-123456789abc:1',[savedNote]):project('harbor-demo','12345678-1234-4234-8234-123456789abc:2',[]));}});
  controller.setProject('harbor-demo');await controller.open();assert.equal(await controller.remove(savedNote.id),true);
  assert.deepEqual(calls[1],{action:'delete',body:{projectId:'harbor-demo',enabled:true,privateMode:false,expectedRevision:'12345678-1234-4234-8234-123456789abc:1',noteId:savedNote.id}});
  assert.deepEqual(controller.snapshot().notes,[]);assert.equal(controller.snapshot().revision,'12345678-1234-4234-8234-123456789abc:2');
});

test('mutation hook revoking the loaded target prevents any save dispatch',async()=>{
 const calls=[];let c;
 c=createProjectMemoryController({beforeMutation:()=>c.close(),request:async(action,body)=>{calls.push({action,project:body.projectId});return success(project());}});
 c.setProject('harbor-demo');await c.open();assert.equal(calls.length,1);
 assert.equal(await c.save(note),false);assert.deepEqual(calls,[{action:'list',project:'harbor-demo'}]);assert.equal(c.snapshot().enabled,false);
});
test('loading render revoking the target prevents even the deferred list transport',async()=>{
 const calls=[];let c;
 c=createProjectMemoryController({render:state=>{if(c&&state.status==='loading')c.close();},request:async(action)=>{calls.push(action);return success(project());}});
 c.setProject('harbor-demo');assert.equal(await c.open(),false);assert.deepEqual(calls,[]);assert.equal(c.snapshot().busy,false);
});
test('saving render entering private mode prevents transport and leaves the new scope intact',async()=>{
 const calls=[];let c;
 c=createProjectMemoryController({render:state=>{if(c&&state.status==='saving')c.setPrivacy({privateMode:true});},request:async(action)=>{calls.push(action);return success(project());}});
 c.setProject('harbor-demo');await c.open();assert.equal(await c.save(note),false);assert.deepEqual(calls,['list']);assert.equal(c.snapshot().privateMode,true);assert.equal(c.snapshot().status,'private');
});

test('saved acknowledgement cannot grant old draft-clear authority after final render changes target',async()=>{
 const calls=[];let c;
 c=createProjectMemoryController({render:state=>{if(c&&state.status==='saved')c.setProject('different-target');},
  request:async(action)=>{calls.push(action);return success(project('harbor-demo','12345678-1234-4234-8234-123456789abc:2',action==='save'?[savedNote]:[]));}});
 c.setProject('harbor-demo');await c.open();assert.equal(await c.save(note),false);
 assert.deepEqual(calls,['list','save']);assert.equal(c.snapshot().projectId,'different-target');assert.equal(c.snapshot().enabled,false);
});
