import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, realpathSync} from 'node:fs';
import path from 'node:path';
import {createOwnershipEvidence} from './owned-process-evidence.mjs';
import {superviseOwnedProbe} from './supervise-owned-probe.mjs';

assert.equal(process.platform, 'win32', 'real Windows runner required');
const runTemp = process.env.RUNNER_TEMP;
assert.ok(runTemp && path.isAbsolute(runTemp), 'missing private runner staging location');
const fixture = path.join(realpathSync(runTemp), 'chloq-job-probe.exe');
assert.ok(lstatSync(fixture).isFile(), 'expected fixed regular fixture');
const pinned = process.argv[2];
assert.match(pinned, /^[0-9a-f]{64}$/);
const digest = () => createHash('sha256').update(readFileSync(fixture)).digest('hex');
assert.equal(digest(), pinned, 'build-recorded fixture digest mismatch');
const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'TEMP', 'TMP'].filter(k => process.env[k]).map(k => [k, process.env[k]]));

for (const trial of ['stop', 'fresh-stop']) {
  const evidence = createOwnershipEvidence(pinned);
  assert.equal(digest(), pinned, 'fixture changed before launch');
  const helper = spawn(fixture, ['--supervised-fixture', evidence.lease], {
    stdio: ['pipe', 'pipe', 'inherit'], cwd: realpathSync(runTemp), env, windowsHide: true,
  });
  helper.stdin.on('error', () => {});
  const monitor = superviseOwnedProbe(helper, pinned, {timeoutMs: 14000, evidence});
  assert.equal(monitor.holdRequired(), true, 'must reserve through launch and provisional receipt');
  helper.stdin.end('S');
  const result = await monitor.outcome;
  if (!result.release) {
    if (helper.exitCode === null && helper.signalCode === null) helper.kill();
    throw Error('Owned fixture did not release: ' + result.reason);
  }
  assert.equal(monitor.holdRequired(), false);
  assert.equal(evidence.status(), 'drained');
  assert.equal(digest(), pinned, 'fixture changed after launch');
  console.log(JSON.stringify({trial, platform: process.platform, scope: 'inert-fixture-only',
    retainedHandleAndJobDrain: 'verified', helperCleanEofAndExit: 'verified',
    releaseCapacityAfterProtocol: 'verified', nativeInference: 'not_tested'}));
}
