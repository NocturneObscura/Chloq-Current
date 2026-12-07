import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

const scope = new AsyncLocalStorage();
const sessions = new Map();
const TTL = 12 * 60 * 60 * 1000;
export const isPrivateExecution = () => scope.getStore() === true;
export const withPrivateBoundary = work => scope.run(true, work);
export const hasPrivateMarker = text => typeof text === 'string' && /(^|\s)#private\b/i.test(text);

export function resolvePrivacy(payload) {
  if (payload.privateMode != null && typeof payload.privateMode !== 'boolean') {
    const error = new Error('privateMode must be boolean'); error.status = 400; throw error;
  }
  if (payload.privacyToken != null) {
    const expiry = sessions.get(payload.privacyToken);
    if (!expiry || expiry < Date.now()) {
      const error = new Error('Private session expired or unknown. Restart the private conversation; cloud execution is forbidden.');
      error.status = 403; throw error;
    }
    sessions.set(payload.privacyToken, Date.now() + TTL);
    return true; // Cannot downgrade an established private session with a false flag.
  }
  return payload.privateMode === true || hasPrivateMarker(payload.prompt)
    || hasPrivateMarker(payload.description) || hasPrivateMarker(payload.partialInput)
    || (Array.isArray(payload.conversationHistory) && payload.conversationHistory.some(turn => hasPrivateMarker(turn?.content)));
}

export function createPrivacyToken() {
  for (const [token, expiry] of sessions) if (expiry < Date.now()) sessions.delete(token);
  if (sessions.size >= 1000) {
    const error = new Error('Private session limit reached; refusing new private sessions.'); error.status = 503; throw error;
  }
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + TTL);
  return token;
}

export function assertPrivateRuntimeEndpoint(endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password
    || url.port !== '8080' || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('Private execution requires the local llama.cpp endpoint http://127.0.0.1:8080');
  }
}

export function installPrivateFetchGuard() {
  const original = globalThis.fetch;
  globalThis.fetch = function(input, options = {}) {
    if (!isPrivateExecution()) return original.call(this, input, options);
    let normalized, url, normalizedOptions;
    try {
      // Request.url can be shadowed without changing fetch's internal URL.
      // Validate a fresh native Request and forward that same representation.
      if(input instanceof Request) {
        normalized=new Request(input,{...options,redirect:'error'});
        url=new URL(normalized.url);
      } else {
        url=new URL(input);
        normalized=url.href;
        normalizedOptions={...options,redirect:'error'};
      }
    } catch { return Promise.reject(new Error('Private execution blocked an outbound request')); }
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.port !== '8080'
      || url.username || url.password || !['/health', '/v1/models', '/v1/chat/completions',
        '/apply-template', '/tokenize', '/props'].includes(url.pathname)
      || url.search || url.hash) return Promise.reject(new Error('Private execution blocked an outbound request'));
    return original.call(this, normalized, normalizedOptions);
  };
}
