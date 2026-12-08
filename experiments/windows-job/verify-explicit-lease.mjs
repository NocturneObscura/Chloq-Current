import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';

const exe = process.argv[2];
assert.ok(process.platform === 'win32' && exe && isAbsolute(exe));
const image = createHash('sha256').update(readFileSync(exe)).digest('hex');

const trials = [
  ['stop-without-grant', 'stop', false],
  ['eof-without-grant', 'eof', false],
  ['prewritten-wrong-grant', 'invalid', false],
  ['partial-grant', 'invalid', false],
  ['granted-then-stop', 'stop', true],
  ['granted-then-duplicate', 'invalid', true],
];

async function run([label, reason, publishes]) {
  const lease = randomUUID();
  const child = spawn(exe, ['--explicit-lease-fixture', lease], {stdio:['pipe','pipe','pipe'],windowsHide:true});
  const frames = [];
  let buffer = '', diagnostics = '', issue;
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-512); });
  child.stdin.on('error', err => { issue ??= new Error(label + ' controller write failed', {cause:err}); });
  const terminate = err => { issue ??= err; child.stdin.destroy(); };
  const timer = setTimeout(() => terminate(new Error(label+' timed out')), 16000);
  const kill = setTimeout(() => child.kill(), 19000);

  const parse = row => {
    const f = JSON.parse(row);
    assert.ok(f.lease === lease && Number.isSafeInteger(f.pid) && f.pid>0 &&
              typeof f.creationTicks === 'string' && /^\d+$/.test(f.creationTicks), label+' identity');
    const [prepared,published] = frames;
    if (f.event === 'prepared') {
      assert.equal(frames.length,0);
      assert.ok(f.originalHandle===true && f.jobMember===true && f.suspended===true && f.imageSha256===image);
      assert.ok(/^[a-f0-9]{32}$/.test(f.grantNonce));
      if (label==='stop-without-grant') child.stdin.write('S');
      else if (label==='eof-without-grant') child.stdin.end();
      else if (label==='partial-grant') child.stdin.end('G'+f.grantNonce.slice(0,4));
      else if (publishes) child.stdin.write('G'+f.grantNonce);
    } else {
      assert.ok(prepared && f.pid===prepared.pid && f.creationTicks===prepared.creationTicks, label+' original switched');
      if (f.event === 'published') {
        assert.ok(publishes && frames.length===1 && f.fixtureReady===true, label+' premature publication');
        child.stdin.write(label==='granted-then-stop' ? 'S' : 'G'+prepared.grantNonce);
      } else {
        assert.equal(f.event,'drained');
        assert.equal(frames.length,publishes?2:1);
        if (publishes) assert.equal(published?.event,'published');
        assert.ok(f.originalHandleSignaled===true && f.activeProcesses===0 && f.reason===reason, label+' drain');
      }
    }
    frames.push(f);
  };
  child.stdout.on('data', chunk => {
    if (issue) return;
    try {
      buffer += chunk;
      assert.ok(buffer.length<4096, label+' output limit');
      let end;
      while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end).trimEnd();buffer=buffer.slice(end+1);parse(line);}
    } catch (err) { terminate(err); }
  });
  try {
    if (label==='prewritten-wrong-grant') child.stdin.write('G'+'0'.repeat(32));
    const [code,signal] = await new Promise((resolve,reject) => {
      child.once('close',(...args)=>resolve(args));
      child.once('error',reject);
    });
    if(issue)throw issue;
    assert.ok(code===0 && signal===null,label+' helper exit: '+diagnostics);
    assert.equal(buffer,'');
    assert.deepEqual(frames.map(f=>f.event),publishes?['prepared','published','drained']:['prepared','drained']);
    console.log(JSON.stringify({trial:label,published:publishes,reason,exactJobDrained:true}));
  } finally { clearTimeout(timer);clearTimeout(kill);child.stdin.destroy(); }
}

for(const trial of trials) await run(trial);
