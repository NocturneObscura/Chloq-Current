import { createHash } from 'node:crypto';
export const contentHash = content => createHash('sha256').update(content).digest('hex');
const timestampWithZone = value => {
  if (typeof value !== 'string') return false;
  const parts = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/);
  if (!parts) return false;
  const [,year,month,day,hour,minute,second,offsetHour=0,offsetMinute=0] = parts.map((part,index)=>index ? Number(part ?? '0') : part);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month-1] &&
    hour <= 23 && minute <= 59 && second <= 59 && offsetHour <= 23 && offsetMinute <= 59 &&
    Number.isFinite(Date.parse(value));
};

// Integrity/provenance checks do not certify the source's factual truth.
export function validateFrozenSource(source) {
  const issues = [];
  if (!source || typeof source !== 'object') return { valid: false, issues: ['INVALID_SOURCE'] };
  if (typeof source.id !== 'string' || !source.id || source.id.length > 128) issues.push('INVALID_SOURCE_ID');
  if (typeof source.content !== 'string' || !source.content || Buffer.byteLength(source.content) > 2 * 1024 * 1024) issues.push('INVALID_SOURCE_CONTENT');
  else if (source.contentHash !== contentHash(source.content)) issues.push('SOURCE_HASH_MISMATCH');
  if (!timestampWithZone(source.capturedAt)) issues.push('INVALID_CAPTURE_TIME');
  try { const url = new URL(source.identity); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) issues.push('INVALID_SOURCE_IDENTITY'); }
  catch { issues.push('INVALID_SOURCE_IDENTITY'); }
  return { valid: !issues.length, issues };
}

export function verifyFrozenQuote(source, expectedInstrument, { nowMs = Date.now(), maxAgeMs = 60000 } = {}) {
  const validation = validateFrozenSource(source);
  if (!validation.valid) return { verdict: 'insufficient_evidence', reason: 'INVALID_SOURCE', issues: validation.issues };
  const quote = source.quote;
  if (!quote || typeof expectedInstrument !== 'string' || !expectedInstrument ||
      !/^[A-Z]{3}$/.test(quote.currency || '') || typeof quote.value !== 'string' ||
      !/^\d+(?:\.\d+)?$/.test(quote.value) || quote.value.replace('.', '').length > 12 ||
      !timestampWithZone(quote.timestamp) || !Number.isFinite(nowMs) ||
      !Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return { verdict: 'insufficient_evidence', reason: 'MISSING_QUOTE_FIELDS' };
  if (quote.instrument !== expectedInstrument) return { verdict: 'contradicted', reason: 'INSTRUMENT_MISMATCH' };
  const age = nowMs - Date.parse(quote.timestamp);
  if (age < 0 || age > maxAgeMs || Date.parse(source.capturedAt) > nowMs ||
      Date.parse(source.capturedAt) < Date.parse(quote.timestamp))
    return { verdict: 'insufficient_evidence', reason: 'QUOTE_TIME_INVALID' };
  // Explicit offset into hashed content ties the numeric assertion to evidence.
  const span = quote.valueSpan;
  if (!Array.isArray(span) || span.length !== 2 || !span.every(Number.isSafeInteger) ||
      span[0] < 0 || span[1] <= span[0] || span[1] > source.content.length ||
      source.content.slice(span[0], span[1]) !== quote.value)
    return { verdict: 'insufficient_evidence', reason: 'QUOTE_VALUE_UNGROUNDED' };
  return { verdict: 'supported', value: quote.value, currency: quote.currency,
    assumptions: ['Quote instrument, currency and timestamp are fixture metadata, not independently audited extraction'],
    instrument: quote.instrument, timestamp: quote.timestamp, evidence: [{
      sourceId: source.id, identity: source.identity, capturedAt: source.capturedAt,
      contentHash: source.contentHash, span, instrument: quote.instrument,
      currency: quote.currency, quoteTimestamp: quote.timestamp
    }],
    limitation: 'Structured fixture consistency only; instrument and semantic source accuracy require audited extraction' };
}
