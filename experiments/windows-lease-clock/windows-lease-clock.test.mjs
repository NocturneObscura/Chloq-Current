import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';
import {attachWindowsLease} from './windows-lease.mjs';

function trial(options) {
  const helper=Object.assign(new EventEmitter(),{pid:1212,exitCode:null,signalCode:null,
    stdout:new PassThrough(),stdin:new PassThrough()});
  const commands=[];
  helper.stdin.on('data',data=>commands.push(data.toString('ascii')));
  const imageSha256='a'.repeat(64),nonce='b'.repeat(32);
  const id={lease:'1'.repeat(8)+'-1111-1111-1111-'+'1'.repeat(12),pid:1500,creationTicks:'134110738871234567'};
  let retained=0;
  const channel=attachWindowsLease(helper,{lease:id.lease,imageSha256,retain:()=>{retained++;return true;},...options});
  const write=(event,data)=>helper.stdout.write(JSON.stringify({event,...id,...data})+'\n');
  return {channel,helper,commands,retained:()=>retained,
    prep:()=>write('prepared',{imageSha256,originalHandle:true,jobMember:true,suspended:true,grantNonce:nonce}),
    published:()=>write('published',{fixtureReady:true}),
    async tidy(){
      write('drained',{originalHandleSignaled:true,activeProcesses:0,reason:'stop'});
      const end=once(helper.stdout,'end');
      helper.stdout.end();await end;
      helper.emit('exit',0,null);helper.emit('close',0,null);
    }};
}
test('required provider missing: no GO, no held slot invented, no release',async()=>{
  const t=trial({requireNativeClock:true});
  t.prep();
  assert.equal(await t.channel.prepared,null);
  assert.equal(t.channel.grant(),false);
  assert.equal(t.retained(),0);
  assert.deepEqual(t.commands,[]);
  assert.equal(t.helper.stdin.writableEnded,true);
  assert.deepEqual(await t.channel.drained,{release:false,reason:'clock-unavailable'});
});
test('native reversal after reservation makes publication unusable and cleanup unknown',async()=>{
  let ticks=9000n;
  const t=trial({requireNativeClock:true,windowsInterruptTicks:()=>ticks});
  t.prep();await t.channel.prepared;
  assert.equal(t.channel.grant(),true);
  t.published();
  assert.equal(await t.channel.publication,true);
  assert.ok(t.channel.current());
  ticks--;
  assert.equal(t.channel.current(),null);
  assert.equal(t.helper.stdin.writableEnded,true);
  await t.tidy();
  assert.deepEqual(await t.channel.drained,{release:false,reason:'clock-unavailable'});
  assert.equal(t.retained(),1);
});
test('native expiry before grant never sends GO even when Node timers have not elapsed',async()=>{
  let ticks=9000n;
  const t=trial({requireNativeClock:true,windowsInterruptTicks:()=>ticks});
  t.prep();await t.channel.prepared;
  ticks+=160000000n;
  assert.equal(t.channel.grant(),false);
  assert.equal(t.retained(),0);
  assert.deepEqual(t.commands,[]);
  assert.deepEqual(await t.channel.drained,{release:false,reason:'deadline'});
});
test('valid native clock still requires exact normal helper exit and clean framed EOF',async()=>{
  const t=trial({requireNativeClock:true,windowsInterruptTicks:()=>9000n});
  t.prep();await t.channel.prepared;
  assert.equal(t.channel.grant(),true);
  t.published();assert.equal(await t.channel.publication,true);
  t.channel.stop();
  assert.equal(t.channel.current(),null);
  await t.tidy();
  assert.deepEqual(await t.channel.drained,{release:true,reason:'confirmed'});
});
test('legitimate pre-failure drain observation stays diagnostic, not a release permit',async()=>{
  let ticks=9000n;
  const t=trial({requireNativeClock:true,windowsInterruptTicks:()=>ticks});
  t.prep();await t.channel.prepared;
  assert.equal(t.channel.grant(),true);
  t.published();assert.equal(await t.channel.publication,true);
  t.helper.stdout.write('{"event":"drained","lease":"11111111-1111-1111-1111-111111111111","pid":1500,"creationTicks":"134110738871234567","originalHandleSignaled":true,"activeProcesses":0,"reason":"stop"}\n');
  assert.equal(t.channel.evidence().matchingDrainFrame,true);
  assert.equal(t.channel.evidence().cleanEof,false);
  ticks--;
  assert.equal(t.channel.current(),null);
  const snapshot=t.channel.evidence();
  assert.deepEqual(snapshot,{original:{pid:1500,creationTicks:'134110738871234567'},matchingDrainFrame:true,
    cleanEof:false,normalHelperExit:false,normalHelperClose:false});
  t.helper.stdout.end();t.helper.emit('exit',0,null);t.helper.emit('close',0,null);
  assert.equal(t.channel.evidence(),snapshot);
  assert.deepEqual(await t.channel.drained,{release:false,reason:'clock-unavailable'});
});
test('native reversal after preparation but before grant prevents any GO or claim',async()=>{
  let ticks=9000n;
  const t=trial({requireNativeClock:true,windowsInterruptTicks:()=>ticks});
  t.prep();assert.ok(await t.channel.prepared);
  ticks--;
  assert.equal(t.channel.grant(),false);
  assert.equal(t.retained(),0);
  assert.deepEqual(t.commands,[]);
  assert.deepEqual(await t.channel.drained,{release:false,reason:'clock-unavailable'});
});
