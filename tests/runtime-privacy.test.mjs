import test from 'node:test';
import assert from 'node:assert/strict';
import { runtimeLoggingIsPrivate } from '../backend/runtimePrivacy.js';

test('private runtime rejects split and equals-form content logging options', () => {
  assert.equal(runtimeLoggingIsPrivate(['serve', '--log-disable']), true);
  assert.equal(runtimeLoggingIsPrivate(['serve']), false);
  assert.equal(runtimeLoggingIsPrivate(['--log-disable=false']), false);
  assert.equal(runtimeLoggingIsPrivate(['--log-disable','--log-disable=false']), false);
  for(const args of [null,{},['--log-disable',null]])
    assert.equal(runtimeLoggingIsPrivate(args),false);
  for (const flag of ['--log-file', '--log-prompts-dir', '--slot-save-path']) {
    assert.equal(runtimeLoggingIsPrivate(['--log-disable', flag, '/tmp/output']), false);
    assert.equal(runtimeLoggingIsPrivate(['--log-disable', `${flag}=/tmp/output`]), false);
  }
});
