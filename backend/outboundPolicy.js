import {AsyncLocalStorage} from 'node:async_hooks';
import {assertOutboundConfigured} from './config.js';

const scope = new AsyncLocalStorage();
const denied = kind => Object.assign(new Error(`OUTBOUND_${kind.toUpperCase()}_DENIED`),
  {code:`OUTBOUND_${kind.toUpperCase()}_DENIED`,status:403});

// Explicit API rights are independent of model-generated needs_web classification.
// Text matching is a conservative veto for common prohibitions, not a language parser.
export function resolveOutboundPermissions(payload = {}, inherited) {
  const value = payload.outboundPermissions;
  if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !['web','cloud'].includes(key) || typeof value[key] !== 'boolean'))) {
    throw Object.assign(new Error('INVALID_OUTBOUND_PERMISSIONS'),{code:'INVALID_OUTBOUND_PERMISSIONS',status:400});
  }
  if (inherited && value && ['web','cloud'].some(kind => value[kind] === true && inherited[kind] === false)) {
    throw denied('permission');
  }
  const text = [payload.prompt,payload.description].filter(value=>typeof value==='string').join('\n');
  const noNetwork = /\b(?:offline only|local only|local-only|no network|do not (?:use|access) (?:any )?network)\b/i.test(text);
  const noWeb = noNetwork || /\b(?:do not|don't|don’t|never)\s+(?:browse|search(?: the web)?|(?:use|access) (?:the )?(?:internet|web))\b|\bno (?:browsing|web search)\b/i.test(text);
  const noCloud = noNetwork || /\b(?:local only|local-only|no cloud)\b|\b(?:do not|don't|don’t|never)\s+(?:use|access) (?:the )?cloud\b/i.test(text);
  return Object.freeze({web:inherited?.web !== false && value?.web !== false && !noWeb,
    cloud:inherited?.cloud !== false && value?.cloud !== false && !noCloud});
}

export function withOutboundPermissions(permissions, work) {
  const parent = scope.getStore();
  const effective = Object.freeze({web:permissions.web === true && parent?.web !== false,
    cloud:permissions.cloud === true && parent?.cloud !== false});
  return scope.run(effective, work);
}
export const webPermissionAllowed = () => scope.getStore()?.web !== false;
export function isOfflineExecution() {
  const permissions = scope.getStore();
  return permissions?.web === false && permissions.cloud === false;
}

export function assertOutboundAllowed(kind) {
  assertOutboundConfigured(kind);
  if (scope.getStore()?.[kind] === false) throw denied(kind);
}
