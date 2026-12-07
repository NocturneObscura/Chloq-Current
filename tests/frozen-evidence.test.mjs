import test from 'node:test';
import assert from 'node:assert/strict';
import { contentHash, validateFrozenSource, verifyFrozenQuote } from '../backend/frozenEvidence.js';
test('frozen quotes require intact content, instrument, currency and timely evidence', () => {
  const content = 'ACME price 12.50 USD';
  const source = { id: 'fixture-1', identity: 'https://example.com/fixture', content, contentHash: contentHash(content), capturedAt: '2026-10-02T00:00:00Z',
    quote: { instrument: 'ACME', currency: 'USD', value: '12.50', timestamp: '2026-10-02T00:00:00Z', valueSpan: [11,16] } };
  const options = { nowMs: Date.parse(source.capturedAt) };
  assert.equal(verifyFrozenQuote(source, 'ACME', options).value, '12.50');
  const evidence=verifyFrozenQuote(source,'ACME',options).evidence[0];
  assert.equal(evidence.identity,source.identity);
  assert.equal(evidence.capturedAt,source.capturedAt);
  assert.equal(evidence.quoteTimestamp,source.quote.timestamp);
  assert.equal(evidence.currency,'USD');
  assert.equal(evidence.instrument,'ACME');
  assert.equal(verifyFrozenQuote(source, 'OTHER', options).verdict, 'contradicted');
  assert.equal(verifyFrozenQuote({ ...source, quote: null }, 'ACME', options).verdict, 'insufficient_evidence');
  assert.equal(validateFrozenSource({ ...source, content: content + 'tampered' }).valid, false);
  assert.equal(validateFrozenSource({...source,capturedAt:'2026-10-02'}).valid,false);
  for(const timestamp of ['2026-02-30T00:00:00Z','1900-02-29T00:00:00Z','2026-04-31T00:00:00Z','2026-10-02T24:00:00Z','2026-10-02T00:00:00+24:00']) {
    assert.equal(validateFrozenSource({...source,capturedAt:timestamp}).valid,false,timestamp);
    assert.equal(verifyFrozenQuote({...source,quote:{...source.quote,timestamp}},'ACME',options).reason,'MISSING_QUOTE_FIELDS',timestamp);
  }
  for(const timestamp of ['2000-02-29T00:00:00Z','2024-02-29T00:00:00.123+05:30'])
    assert.equal(validateFrozenSource({...source,capturedAt:timestamp}).valid,true,timestamp);
  assert.equal(verifyFrozenQuote({...source,quote:{...source.quote,timestamp:'2026-10-02T00:00:00'}},'ACME',options).reason,'MISSING_QUOTE_FIELDS');
  assert.equal(verifyFrozenQuote(source, 'ACME', { nowMs: options.nowMs + 120000 }).reason, 'QUOTE_TIME_INVALID');
  assert.equal(verifyFrozenQuote({ ...source, capturedAt: '2026-10-02T00:00:01Z' }, 'ACME', options).reason, 'QUOTE_TIME_INVALID');
  assert.equal(verifyFrozenQuote({ ...source, quote: { ...source.quote, value: '0' } }, 'ACME', options).reason, 'QUOTE_VALUE_UNGROUNDED');
});
test('numeric evidence spans must fit entirely inside the hashed source', () => {
  const content='ACME 2',timestamp='2026-10-02T00:00:00Z';
  const source={id:'quote',identity:'https://example.com/quote',content,contentHash:contentHash(content),capturedAt:timestamp,
    quote:{instrument:'ACME',currency:'USD',value:'2',timestamp,valueSpan:[5,100]}};
  assert.equal(verifyFrozenQuote(source,'ACME',{nowMs:Date.parse(timestamp)}).reason,'QUOTE_VALUE_UNGROUNDED');
  source.quote.valueSpan=[5,6];
  assert.equal(verifyFrozenQuote(source,'ACME',{nowMs:Date.parse(timestamp)}).verdict,'supported');
});
