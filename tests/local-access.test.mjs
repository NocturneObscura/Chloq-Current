import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLocalBinding, localRequestError } from '../backend/localAccess.js';

test('deployment refuses remote binding and spoofed browser authorities', () => {
  assert.equal(validateLocalBinding(), '127.0.0.1');
  for (const host of ['0.0.0.0', '::', '192.168.1.2', 'localhost']) {
    assert.throws(() => validateLocalBinding(host), /remote listening is disabled/);
  }
  const port = 3210;
  assert.equal(localRequestError({ host: 'localhost:3210' }, port), null);
  assert.equal(localRequestError({ host: '127.0.0.1:3210', origin: 'http://127.0.0.1:3210' }, port), null);
  for (const headers of [{}, { host: 'evil.example:3210' }, { host: 'localhost:3210', origin: 'null' }, { host: 'localhost:3210', 'sec-fetch-site': 'cross-site' }]) {
    assert.ok(localRequestError(headers, port));
  }
});
