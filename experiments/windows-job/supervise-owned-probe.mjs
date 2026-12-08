import {createOwnershipEvidence} from './owned-process-evidence.mjs';

const FRAME_MAX = 1024;
const KEYS = {
  owned: ['event','lease','pid','creationTicks','imageSha256','originalHandle','jobMember'],
  drained: ['event','lease','pid','creationTicks','originalHandleSignaled','activeProcesses'],
};

// Diagnostic glue for an already-spawned, pinned inert helper only.
// Install before its stdout is consumed. This function never spawns,
// terminates, resolves an executable, or infers a hold may be discarded.
export function superviseOwnedProbe(helper, imageSha256, {
  timeoutMs = 10000,
  evidence = createOwnershipEvidence(imageSha256),
} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 30000)
    throw new TypeError('Expected a positive bounded timeout');

  const stdout = helper?.stdout;
  const deadline = performance.now() + timeoutMs;
  let settle, terminal, eof = false, exited = false, frames = 0, total = 0, used = 0;
  const bytes = Buffer.alloc(FRAME_MAX);
  const decoder = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
  const outcome = new Promise(resolve => { settle = resolve; });
  const timer = setTimeout(() => finish(false,'timeout'), timeoutMs);
  function finish(release, reason) {
    if (terminal) return;
    if (!release) evidence.lost();
    clearTimeout(timer);
    terminal = Object.freeze({release, reason});
    settle(terminal);
  }
  function live() {
    if (!terminal && performance.now() >= deadline) finish(false,'timeout');
    return !terminal;
  }
  function frame() {
    if (++frames > 2) throw Error('extra frame');
    const size = used && bytes[used-1]===13 ? used-1 : used;
    const text = decoder.decode(bytes.subarray(0,size));
    const row = JSON.parse(text);
    const keys = row?.event === 'owned' ? KEYS.owned : row?.event === 'drained' ? KEYS.drained : null;
    if (!keys || JSON.stringify(row)!==text || Object.keys(row).length!==keys.length ||
        !keys.every(key => Object.hasOwn(row,key))) throw Error('invalid frame');
    evidence.accept(row);
    used = 0;
  }
  // Even a failed spawn may emit asynchronous errors after its PID check.
  helper?.on('error', () => finish(false,'helper-error'));
  stdout?.on('error', () => finish(false,'transport-error'));
  if (!Number.isSafeInteger(helper?.pid) || helper.pid <= 0 || helper.exitCode !== null ||
      helper.signalCode !== null || !stdout || stdout.destroyed || stdout.readableDidRead ||
      stdout.readableEnded || evidence.status() !== 'unverified') {
    finish(false,'unverified-helper');
  } else {
    stdout.once('close', () => { if (!eof) finish(false,'transport-closed'); });
    stdout.on('data', chunk => {
      if (!live()) return;
      try {
        if (eof || !Buffer.isBuffer(chunk) || (total += chunk.byteLength) > 2*(FRAME_MAX+1))
          throw Error('invalid framing');
        for (const byte of chunk) {
          if (byte === 10) frame();
          else {
            if (used >= FRAME_MAX) throw Error('oversized frame');
            bytes[used++] = byte;
          }
        }
      } catch {
        finish(false,'invalid-frame');
      }
    });
    stdout.once('end', () => {
      if (!live()) return;
      if (used || frames !== 2 || evidence.status() !== 'drain-reported')
        return finish(false,'incomplete-eof');
      eof = true;
    });
    helper.once('exit', (code,signal) => {
      if (!live()) return;
      if (code!==0 || signal!==null) return finish(false,'helper-exit-failed');
      exited = true;
    });
    helper.once('close', (code,signal) => {
      if (!live()) return;
      if (!eof || !exited || code!==0 || signal!==null) return finish(false,'unverified-close');
      try {
        if (evidence.finish() !== 'drained') throw Error('unverified drain');
        finish(true,'verified-drain');
      } catch {
        finish(false,'unverified-drain');
      }
    });
  }
  return Object.freeze({
    lease: evidence.lease,
    outcome,
    holdRequired: () => terminal?.release !== true,
  });
}
