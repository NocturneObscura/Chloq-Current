import {assertOutboundAllowed} from './outboundPolicy.js';
import https from 'node:https';
import { isPrivateExecution } from './privacyBoundary.js';
import {readBoundedJson} from './boundedResponse.js';
import {cloudTextCompletion} from './cloudCompletion.js';
import {assertProjectMemoryOutboundAllowed} from './projectMemoryContext.js';

const DEFAULT_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3-super-120b-a12b';

function postJsonIpv4(url, headers, body, timeoutMs, signal) {
  assertOutboundAllowed('cloud');
  assertProjectMemoryOutboundAllowed();
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    let settled=false;
    const finish = (error, value) => {
      if(settled)return;settled=true;clearTimeout(deadline);signal?.removeEventListener('abort',cancel);
      if (error) reject(error); else resolve(value);
    };
    const request = https.request(url, {
      method: 'POST',
      family: 4,
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body) },
      timeout: timeoutMs
    }, response => {
      const limit=8*1024*1024,buffer=Buffer.allocUnsafe(limit);let bytes=0;
      response.on('data', chunk => {
        if(settled)return;
        const data=typeof chunk==='string'?Buffer.from(chunk,'utf8'):chunk;
        if(bytes+data.byteLength>limit){
          const error=new Error('NVIDIA response exceeded size limit');finish(error);request.destroy(error);return;
        }
        buffer.set(data,bytes);bytes+=data.byteLength;
      });
      response.on('error', error => finish(error));
      response.on('aborted', () => finish(new Error('NVIDIA response was interrupted')));
      response.on('end', () => finish(null, {
        ok: response.statusCode >= 200 && response.statusCode < 300,
        status: response.statusCode,
        json: async () => {
          try { return JSON.parse(buffer.subarray(0,bytes).toString('utf8')); } catch { return {}; }
        }
      }));
    });
    const failAndDestroy=error=>{finish(error);request.destroy(error);};
    request.on('timeout', () => failAndDestroy(new Error(`NVIDIA API timed out after ${timeoutMs} ms`)));
    const deadline = setTimeout(() => failAndDestroy(new Error(`NVIDIA deadline exceeded after ${timeoutMs} ms`)), timeoutMs);
    request.on('error', error => finish(error));
    const cancel=()=>failAndDestroy(signal.reason instanceof Error?signal.reason:new Error('NVIDIA request cancelled'));
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted){cancel();return;}
    request.end(body);
  });
}

export async function generateNvidiaChat({
  apiKey,
  messages,
  model = DEFAULT_MODEL,
  temperature = 1.0,
  maxTokens = 2048,
  timeoutMs = 120000,
  fetchImpl = null,
  signal,checkBudget
}) {
  assertOutboundAllowed('cloud');
  assertProjectMemoryOutboundAllowed();
  if (isPrivateExecution()) throw new Error('Cloud execution is disabled in private mode');
  signal?.throwIfAborted();
  if (!apiKey) throw new Error('NVIDIA API key is not configured');
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('NVIDIA messages are required');
  if(!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>4096)throw new Error('Invalid bounded NVIDIA output budget');
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw new Error('Invalid bounded NVIDIA deadline');

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`
  };
  const body = JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, stream: false });
  // Native transport has its own whole-response timer;fetch needs the same
  // signal through body reads,not merely until headers arrive.
  const requestSignal=fetchImpl?(signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs)):signal;
  checkBudget?.();
  assertOutboundAllowed('cloud');
  const response = fetchImpl
    ? await fetchImpl(DEFAULT_ENDPOINT, {
        method: 'POST', redirect: 'error', headers, body, signal: requestSignal
      })
    : await postJsonIpv4(DEFAULT_ENDPOINT, headers, body, timeoutMs,signal);

  if (!response.ok) {
    const body = await (fetchImpl ? readBoundedJson(response,8*1024*1024,{signal:requestSignal}) : response.json()).catch(() => {requestSignal?.throwIfAborted();return {};});
    const message = body?.detail || body?.error?.message || `NVIDIA API returned status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  const data = await (fetchImpl ? readBoundedJson(response,8*1024*1024,{signal:requestSignal}) : response.json());
  requestSignal?.throwIfAborted();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('NVIDIA API returned no assistant content');
  const final=cloudTextCompletion(data,'nvidia');
  return { content:final.content, model: data.model || model, completion:final.completion };
}

export function isRetryableNvidiaError(error) {
  return [408, 409, 429, 500, 502, 503, 504].includes(Number(error?.status));
}

export const NVIDIA_DEFAULT_MODEL = DEFAULT_MODEL;
