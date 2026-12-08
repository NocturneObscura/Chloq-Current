import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {attachWindowsLease} from './windows-lease.mjs';

const lease='12345678-1234-4123-a123-123456789012', digest='a'.repeat(64), nonce='b'.repeat(32);
const rows={
  prepared:{event:'prepared',lease,pid:7,creationTicks:'123',imageSha256:digest,originalHandle:true,jobMember:true,suspended:true,grantNonce:nonce},
  published:{event:'published',lease,pid:7,creationTicks:'123',fixtureReady:true},
  drained:{event:'drained',lease,pid:7,creationTicks:'123',originalHandleSignaled:true,activeProcesses:0,reason:'stop'}
};
function rig(retain=()=>true){
  const helper=Object.assign(new EventEmitter(),{pid:11,exitCode:null,signalCode:null,stdin:new PassThrough(),stdout:new PassThrough()});
  const input=[];
  helper.stdin.on('data',b=>input.push(String(b)));
  const control=attachWindowsLease(helper,{lease,imageSha256:digest,retain,timeoutMs:1000});
  return {helper,input,control,emit:(kind,override)=>helper.stdout.write(JSON.stringify({...rows[kind],...override})+'\n'),
    end:()=>helper.stdout.end(), close:code=>{helper.emit('exit',code,null);helper.emit('close',code,null);}};
}
test('retain before grant; same worker becomes ready; release requires clean EOF and exit',async()=>{
  let retained=false;const r=rig(identity=>{retained=identity.pid===7;return retained;});
  assert.equal(r.control.grant(),false);
  r.emit('prepared');assert.equal((await r.control.prepared).pid,7);
  assert.equal(r.control.grant(),true);assert.equal(retained,true);
  assert.deepEqual(r.input,['G'+nonce]);
  r.emit('published');assert.equal(await r.control.publication,true);
  assert.equal(r.control.grant(),false);
  r.control.stop();assert.equal(r.control.current(),null);
  r.emit('drained');r.close(0);
  let released=false;r.control.drained.then(()=>{released=true;});
  await Promise.resolve();assert.equal(released,false);
  r.end();assert.equal((await r.control.drained).release,true);
  assert.deepEqual(r.input,['G'+nonce,'S']);
});
test('denied retention sends no grant; before-grant Stop still requires exact cleanup',async()=>{
  const r=rig(()=>false);r.emit('prepared');await r.control.prepared;
  assert.equal(r.control.grant(),false);assert.deepEqual(r.input,[]);
  r.control.stop();assert.equal(await r.control.publication,false);
  r.emit('drained');r.end();r.close(0);assert.equal((await r.control.drained).release,true);
  assert.deepEqual(r.input,['S']);
});
test('changed owner, early publish, extra bytes or bad helper exit never release', async()=>{
  for(const mode of ['changed','early','extra','exit']){
    const r=rig();
    r.emit('prepared');await r.control.prepared;
    if(mode!=='early')assert.equal(r.control.grant(),true);
    if(mode==='changed')r.emit('published',{creationTicks:'124'});
    else if(mode==='early')r.emit('published');
    else {r.emit('published');r.emit('drained');if(mode==='extra')r.helper.stdout.write('extra');}
    r.end();r.close(mode==='exit'?9:0);
    assert.equal((await r.control.drained).release,false,mode);
    assert.equal(r.control.current(),null,mode);
  }
});
test('Stop revokes publication even if the same worker became ready in flight',async()=>{
  const r=rig();r.emit('prepared');await r.control.prepared;
  r.control.grant();r.control.stop();r.emit('published');
  assert.equal(await r.control.publication,false);assert.equal(r.control.current(),null);
  r.emit('drained');r.end();r.close(0);assert.equal((await r.control.drained).release,true);
});
test('a falsy or asynchronous claim never grants and unexpected streams fail closed',async()=>{
  const r=rig(()=>Promise.resolve(true));
  r.emit('prepared');await r.control.prepared;
  assert.equal(r.control.grant(),false);
  assert.deepEqual(r.input,[]);
  r.helper.stdout.destroy();r.close(0);
  assert.equal((await r.control.drained).release,false);
});
test('end of stream without exact terminal evidence cannot free a retained slot',async()=>{
  const r=rig();r.emit('prepared');await r.control.prepared;
  r.control.grant();r.emit('published');await r.control.publication;
  r.end();r.close(0);
  assert.equal((await r.control.drained).release,false);
});

test('publication is only a wake and a trailing malformed batch loses the live owner',async()=>{
  const r=rig();r.emit('prepared');await r.control.prepared;r.control.grant();
  r.helper.stdout.write(JSON.stringify(rows.published)+'\n{}\n');
  assert.equal(await r.control.publication,true);
  assert.equal(r.control.current(),null);
  assert.equal((await r.control.drained).release,false);
});
test('clean close without matching exit evidence does not authorize a release',async()=>{
  const r=rig();r.emit('prepared');await r.control.prepared;r.control.stop();
  r.emit('drained');r.end();r.helper.emit('close',0,null);
  assert.equal((await r.control.drained).release,false);
});
