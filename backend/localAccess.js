/** Local-first deployment boundary; not authentication against local processes. */
export function validateLocalBinding(host = '127.0.0.1') {
  if (host !== '127.0.0.1') throw new Error('CHLOQ must bind to 127.0.0.1; remote listening is disabled.');
  return host;
}

export function localRequestError(headers, port) {
  const authorities = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  if (!authorities.has(headers.host?.toLowerCase())) return 'Invalid local Host header.';
  const origins = new Set([...authorities].map(host => `http://${host}`));
  if (headers.origin && !origins.has(headers.origin)) return 'Cross-origin requests are not allowed.';
  // Covers browser requests that omit Origin (for example cross-site GETs).
  if (headers['sec-fetch-site'] && !['same-origin', 'same-site', 'none'].includes(headers['sec-fetch-site'])) {
    return 'Cross-site browser requests are not allowed.';
  }
  return null;
}
