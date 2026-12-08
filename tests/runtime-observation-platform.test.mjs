import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { observeOwnedRuntime } from '../backend/runtimeObservation.js';

test('an unsupported platform never reads a Linux ownership record', () => {
  const original = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = () => { reads++; throw new Error('unexpected read'); };
  try {
    assert.equal(observeOwnedRuntime({ root: '/unused', status: null, platform: 'win32' }), null);
    assert.equal(reads, 0);
  } finally { fs.readFileSync = original; }
});

test('ownership observed before reading argv is insufficient if the process identity then changes', () => {
  const pid = 1234, root = path.resolve('fixture-root');
  const executable = path.join(root, 'runtime'), model = path.join(root, 'fixture.gguf');
  const stat = '/proc/1234/stat', boot = '12345678-1234-1234-1234-123456789012';
  const pidPath = path.join(root, 'logs', 'llama-server.pid');
  const original = fs.readFileSync, realpath = fs.realpathSync;
  let observations = 0, stable = true, rssAvailable = true;
  fs.readFileSync = file => {
    if (file === pidPath) return String(pid);
    if (file === pidPath+'.identity') return JSON.stringify({pid,startTime:'44',bootId:boot});
    if (file === stat) {
      observations++;
      const fields = Array(20).fill('0');
      fields[19] = !stable && observations>1 ? '45' : '44';
      return pid+' (fixture) '+fields.join(' ');
    }
    if (file === '/proc/sys/kernel/random/boot_id') return boot;
    if (file === '/proc/1234/status' && rssAvailable) return 'VmRSS: 2048 kB\n';
    if (file === '/proc/1234/cmdline') return ['llama-server','serve','--model',model].join('\0');
    throw new Error('unexpected read: '+file);
  };
  fs.realpathSync = file => file === '/proc/1234/exe' ? executable : file;
  try {
    const options = {root, status:{runtime:{executable},tiers:{'3B':{path:model}}}, platform:'linux'};
    assert.equal(observeOwnedRuntime(options)?.tier, '3B');
    const rssOptions = {...options, withRss:true};
    assert.equal(observeOwnedRuntime(rssOptions)?.rssMiB, 2);
    rssAvailable = false;
    assert.equal(observeOwnedRuntime(rssOptions), null);
    rssAvailable = true;
    stable = false;
    observations = 0;
    assert.equal(observeOwnedRuntime(options), null);
    assert.equal(observations, 2);
    observations = 0;
    assert.equal(observeOwnedRuntime(rssOptions), null);
    assert.equal(observations, 2);
  } finally {
    fs.readFileSync = original;
    fs.realpathSync = realpath;
  }
});
