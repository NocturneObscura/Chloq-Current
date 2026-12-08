import {spawn} from 'node:child_process';
import {createOwnershipEvidence} from './owned-process-evidence.mjs';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';
import {superviseOwnedProbe} from './supervise-owned-probe.mjs';

const image = 'a'.repeat(64);
function trial(options) {
  const helper = new EventEmitter();
  helper.pid = 991;
  helper.exitCode = null;
  helper.signalCode = null;
  helper.stdout = new PassThrough();
  const monitor = superviseOwnedProbe(helper, image, options);
  const id = {lease: monitor.lease, pid: 1500, creationTicks: '134110738871234567'};
  const owned = JSON.stringify({event:'owned', ...id, imageSha256:image, originalHandle:true, jobMember:true});
  const drained = JSON.stringify({event:'drained', ...id, originalHandleSignaled:true, activeProcesses:0});
  const frames = [owned, drained].join('\n') + '\n';
  const exit = (code=0, signal=null) => helper.emit('exit', code, signal);
  const close = (code=0, signal=null) => helper.emit('close', code, signal);
  const eof = () => {
    const ended = new Promise(resolve => helper.stdout.once('end', resolve));
    helper.stdout.end();
    return ended;
  };
  return {helper, monitor, frames, exit, close, eof};
}

test('split and coalesced frames still require clean EOF, normal exit, and close', async () => {
  for (const exitFirst of [true,false]) {
    const t = trial();
    t.helper.stdout.write(t.frames.slice(0,31));
    t.helper.stdout.write(t.frames.slice(31));
    assert.equal(t.monitor.holdRequired(), true);
    if (exitFirst) t.exit();
    await t.eof();
    if (!exitFirst) t.exit();
    assert.equal(t.monitor.holdRequired(), true);
    t.close();
    assert.deepEqual(await t.monitor.outcome, {release:true, reason:'verified-drain'});
    assert.equal(t.monitor.holdRequired(), false);
  }
});

for (const [name, act] of [
  ['truncated frame', async t => {t.helper.stdout.write(t.frames.slice(0,-1)); await t.eof();}],
  ['extra frame', async t => {t.helper.stdout.write(t.frames + '{}\n');}],
  ['invalid UTF-8', async t => {t.helper.stdout.write(Buffer.from([255,10]));}],
  ['duplicate JSON field', async t => {t.helper.stdout.write(t.frames.replace('"event":"owned"','"event":"owned","event":"owned"'));}],
  ['over-limit frame', async t => {t.helper.stdout.write('a'.repeat(1025));}],
  ['missing clean EOF', async t => {t.helper.stdout.write(t.frames); t.exit(); t.close();}],
  ['missing exact helper exit', async t => {t.helper.stdout.write(t.frames); await t.eof(); t.close();}],
  ['nonzero exit', async t => {t.helper.stdout.write(t.frames); await t.eof(); t.exit(7); t.close(7);}],
  ['signal exit', async t => {t.helper.stdout.write(t.frames); await t.eof(); t.exit(null,'SIGTERM'); t.close(null,'SIGTERM');}],
  ['pipe error', async t => {t.helper.stdout.write(t.frames); t.helper.stdout.destroy(new Error('pipe'));}],
  ['process error', async t => {t.helper.stdout.write(t.frames); t.helper.emit('error',new Error('process'));}],
  ['stream closed before EOF', async t => {t.helper.stdout.write(t.frames); t.helper.stdout.destroy();}],
]) {
  test(name + ' holds the slot even if apparently good terminal events follow', async () => {
    const t = trial();
    await act(t);
    assert.equal((await t.monitor.outcome).release, false);
    if (!t.helper.stdout.destroyed) t.helper.stdout.end();
    t.exit();
    t.close();
    assert.equal(t.monitor.holdRequired(), true);
  });
}

test('a reported drain cannot release after a deadline', async () => {
  const t = trial({timeoutMs:5});
  t.helper.stdout.write(t.frames);
  assert.deepEqual(await t.monitor.outcome, {release:false, reason:'timeout'});
  await t.eof();
  t.exit();
  t.close();
  assert.equal(t.monitor.holdRequired(), true);
});


test('exact ChildProcess and real pipes settle after clean CRLF frames and code-zero exit', async () => {
  const evidence = createOwnershipEvidence(image);
  const source = `
    const id = {lease:process.argv[1], pid:1500, creationTicks:'134110738871234567'};
    for (const row of [
      {event:'owned', ...id, imageSha256:process.argv[2], originalHandle:true, jobMember:true},
      {event:'drained', ...id, originalHandleSignaled:true, activeProcesses:0},
    ]) process.stdout.write(JSON.stringify(row) + '\\r\\n');
  `;
  const helper = spawn(process.execPath, ['-e',source,evidence.lease,image],
    {stdio:['ignore','pipe','ignore'],windowsHide:true});
  const monitor = superviseOwnedProbe(helper, image, {evidence});
  assert.deepEqual(await monitor.outcome, {release:true, reason:'verified-drain'});
});

test('successful exit without a framed receipt cannot release', async () => {
  const helper = spawn(process.execPath, ['-e',''],
    {stdio:['ignore','pipe','ignore'],windowsHide:true});
  const monitor = superviseOwnedProbe(helper, image);
  assert.deepEqual(await monitor.outcome, {release:false, reason:'incomplete-eof'});
});
