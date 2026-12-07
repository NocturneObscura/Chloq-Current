import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getSystemMetrics } from './hardwareVector.js';
import { orchestrate } from './executionOrchestrator.js';
import { searchWeb, formatSearchContext, extractSearchQuery, taskNeedsWebSearch } from './webSearch.js';
import { loadConfig as getCentralConfig } from './config.js';
import { getKeys, addKey, removeKey, listKeys, maskKey } from './keyStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Static file directory — supports both reorganized (backend/server.js → ../frontend/)
// and legacy flat layout (server.js → ./public/)
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const LEGACY_PUBLIC_DIR = path.join(__dirname, 'public');
let PUBLIC_DIR;
if (fs.existsSync(path.join(FRONTEND_DIR, 'index.html'))) {
  PUBLIC_DIR = FRONTEND_DIR;
} else if (fs.existsSync(path.join(LEGACY_PUBLIC_DIR, 'index.html'))) {
  PUBLIC_DIR = LEGACY_PUBLIC_DIR;
} else {
  PUBLIC_DIR = __dirname;
}

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

// Load config dynamically for changes
function loadConfig() {
  return getCentralConfig();
}

const server = http.createServer(async (req, res) => {
  const config = loadConfig();

  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // API Endpoint: Get live laptop metrics
  if (req.method === 'GET' && req.url === '/api/metrics') {
    try {
      const metrics = await getSystemMetrics();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(metrics));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // API Endpoint: Run routing orchestrator
  if (req.method === 'POST' && req.url === '/api/orchestrate') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const userPrompt = payload.prompt;

        // Input validation guard
        if (!userPrompt || typeof userPrompt !== 'string' || userPrompt.trim() === '') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: "Invalid prompt: 'prompt' must be a non-empty string." }));
          return;
        }

        const mockMode = payload.mockMode !== undefined ? payload.mockMode : true;

        const plan = await orchestrate(userPrompt, { 
          mockMode, 
          metrics: payload.metrics,
          hasImage: payload.hasImage || false,
          simulatedComplexity: payload.simulatedComplexity !== undefined ? parseInt(payload.simulatedComplexity, 10) : undefined,
          // FIX 8: Clamp to sane range (5-50%) server-side, independent of client
          minFreeRamPercent: (() => {
            if (payload.minFreeRamPercent === undefined) return undefined;
            const parsed = parseInt(payload.minFreeRamPercent, 10);
            if (Number.isNaN(parsed)) return 20; // non-numeric → safe default
            return Math.max(5, Math.min(50, parsed));
          })()
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(plan));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // =========================================================================
  // API Endpoint: Execute single task
  // 
  // ROUTING LOGIC:
  //   Cloud tasks               → Gemini API (if key provided)
  //   Local tasks needing web   → 3B model + DuckDuckGo web search (RAG)
  //   Local tasks (simple)      → 3B model (llama3.2:3b)
  //   Local tasks (mid/coding)  → 7B coder (qwen2.5-coder:7b)
  //   Local tasks (heavy)       → 9B model (qwen3.5:9b)
  // =========================================================================
  if (req.method === 'POST' && req.url === '/api/execute-task') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const { taskId, description, hub, partialInput, needs_web, reasoning_type, complexity } = payload;
        const reqApiKey = payload.apiKey;
        const imageData = payload.imageData; // base64 data URL from frontend
        const conversationHistory = payload.conversationHistory || []; // [{role, content}]
        // PART B: Key resolution chain — encrypted keystore replaces config.json plaintext
        const storedKeys = getKeys('gemini');
        const apiKey = reqApiKey || storedKeys[0] || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

        let output = "";
        let model_used = "";
        let web_results = null;

        // ── Helper: format conversation history as context ────────────────────
        function formatConversationContext(maxLen) {
          if (!conversationHistory || conversationHistory.length === 0) return '';
          // Build from most recent backward to stay within budget
          const lines = [];
          let totalLen = 0;
          for (let i = conversationHistory.length - 1; i >= 0; i--) {
            const h = conversationHistory[i];
            const prefix = h.role === 'user' ? 'User' : 'Assistant';
            const line = `${prefix}: ${h.content}`;
            if (totalLen + line.length > maxLen) break;
            lines.unshift(line);
            totalLen += line.length;
          }
          if (lines.length === 0) return '';
          return `=== CONVERSATION HISTORY ===\n${lines.join('\n')}\n=== END HISTORY ===\n\n`;
        }

        // ── Helper: build a synthesis prompt from prior task outputs ──────────
        const MAX_CONTEXT_CLOUD = 8000;
        const MAX_CONTEXT_LOCAL = 3500;
        const MAX_HISTORY_CLOUD = 3000;
        const MAX_HISTORY_LOCAL = 1500;

        function buildSynthesisPrompt(context, taskDesc, maxLen, historyBudget) {
          const safe = context && context.length > maxLen
            ? context.substring(0, maxLen) + '\n\n[...context truncated for length...]'
            : context;
          
          const isCompile = reasoning_type === 'formatting' || reasoning_type === 'summarization'
            || taskDesc.toLowerCase().includes('compile') || taskDesc.toLowerCase().includes('synthesize');
          
          if (isCompile) {
            // Compile tasks: DON'T inject conversation history — only prior subtask outputs
            if (!safe) return taskDesc;
            return `You have received outputs from multiple AI research subtasks below.\nYour ONLY job is to compile and organize them into ONE coherent, well-structured final response.\nDo NOT generate new content or make things up — only organize and combine what is provided.\n\n=== SUBTASK OUTPUTS ===\n${safe}\n=== END OUTPUTS ===\n\nInstruction: ${taskDesc}`;
          }
          
          // Non-compile tasks: inject conversation history for continuity
          const history = formatConversationContext(historyBudget || MAX_HISTORY_CLOUD);
          
          if (!safe) {
            return `${history}Task: ${taskDesc}`;
          }
          return `${history}Context from previous tasks:\n${safe}\n\nTask: ${taskDesc}`;
        }

        // ── Helper: build Gemini API parts (text + optional image) ──────────
        function buildGeminiParts(promptText) {
          const parts = [{ text: promptText }];
          if (imageData && imageData.startsWith('data:image/')) {
            const mimeMatch = imageData.match(/^data:(image\/\w+);base64,/);
            if (mimeMatch) {
              const mimeType = mimeMatch[1];
              const base64Content = imageData.replace(/^data:image\/\w+;base64,/, '');
              parts.push({
                inlineData: {
                  mimeType: mimeType,
                  data: base64Content
                }
              });
            }
          }
          return parts;
        }

      if (hub.toLowerCase() === 'cloud') {
          // ================================================================
          // CLOUD EXECUTION — Gemini API (multi-turn with memory)
          // FIX 2: On 429/quota, rotate keys then fall back to local model
          // ================================================================

          // PART B: Build full key pool — client key + encrypted keystore + env vars
          // Deduplicate so we don't retry the same key twice on 429
          const keyPool = [...new Set([
            reqApiKey,
            ...storedKeys,
            process.env.GEMINI_API_KEY,
            process.env.GOOGLE_API_KEY
          ].filter(Boolean))];
          let cloudSuccess = false;

          for (let keyIdx = 0; keyIdx < keyPool.length && !cloudSuccess; keyIdx++) {
            const currentKey = keyPool[keyIdx];
            // PART B: Use centralized maskKey() — never log full API keys
            const maskedKey = maskKey(currentKey);

            const prompt = buildSynthesisPrompt(partialInput, description, MAX_CONTEXT_CLOUD, MAX_HISTORY_CLOUD);

            // Build multi-turn contents array for native Gemini conversation memory
            const contents = [];
            
            // Add conversation history as prior turns (Gemini uses 'user' and 'model' roles)
            if (conversationHistory && conversationHistory.length > 0) {
              // Budget: include most recent history that fits within MAX_HISTORY_CLOUD chars
              let historyBudget = MAX_HISTORY_CLOUD;
              const historyTurns = [];
              for (let i = conversationHistory.length - 1; i >= 0; i--) {
                const h = conversationHistory[i];
                if (historyBudget - h.content.length < 0) break;
                historyBudget -= h.content.length;
                historyTurns.unshift(h);
              }
              for (const h of historyTurns) {
                contents.push({
                  role: h.role === 'user' ? 'user' : 'model',
                  parts: [{ text: h.content }]
                });
              }
            }
            
            // Current prompt as the final user message (with image if attached)
            contents.push({ role: 'user', parts: buildGeminiParts(prompt) });

            try {
              const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${currentKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents })
              });

              if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                const status = response.status;
                const errMsg = errData.error?.message || '';
                
                // ── Rate limit / quota exhaustion — try next key ──────────
                if (status === 429 || errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('rate limit') || errMsg.toLowerCase().includes('resource exhausted')) {
                  console.warn(`[CHLOQ] Gemini API rate limited with key ${maskedKey} (${status}): ${errMsg}. Trying next key...`);
                  continue; // Try next key in pool
                } else {
                  throw new Error(errMsg || `Gemini API returned status ${status}`);
                }
              } else {
                const data = await response.json();
                output = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response received from cloud model.";
                model_used = "gemini-2.5-flash";
                cloudSuccess = true;
              }
            } catch (fetchErr) {
              console.warn(`[CHLOQ] Cloud call failed with key ${maskedKey}: ${fetchErr.message}`);
              continue; // Try next key
            }
          }

          // ── FIX 2: All keys exhausted — fall back to local model ───────
          if (!cloudSuccess && keyPool.length > 0) {
            console.warn(`[CHLOQ] All API keys exhausted for cloud task ${taskId}. Falling back to local model.`);
            const endpoint = config.ollama?.endpoint || "http://localhost:11434";
            const lightModel = config.ollama?.lightWorkerModel || "llama3.2:3b";

            try {
              const pingCheck = await fetch(`${endpoint}/api/tags`, {
                signal: AbortSignal.timeout(3000)
              }).catch(() => null);

              if (pingCheck && pingCheck.ok) {
                const localPrompt = buildSynthesisPrompt(partialInput, description, MAX_CONTEXT_LOCAL, MAX_HISTORY_LOCAL);
                const localResponse = await fetch(`${endpoint}/api/generate`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    model: lightModel,
                    prompt: localPrompt,
                    system: `You are a helpful assistant. Answer the task directly and concisely. No preamble, no fluff.`,
                    options: { temperature: 0.5, num_predict: 1024 },
                    stream: false
                  }),
                  signal: AbortSignal.timeout(120000)
                });

                if (localResponse.ok) {
                  const localData = await localResponse.json();
                  output = localData.response || '';
                  model_used = `gemini-2.5-flash (rate-limited) → ${lightModel}`;
                  cloudSuccess = true;
                }
              }
            } catch (localFallbackErr) {
              console.warn(`[CHLOQ] Local fallback also failed: ${localFallbackErr.message}`);
            }
          }

          // ── If everything failed, show the rate limit message ──────────
          if (!cloudSuccess) {
            if (keyPool.length === 0) {
              output = `[MOCK CLOUD] No Gemini API Key provided. Task: "${description}"`;
              model_used = "mock-cloud";
            } else {
              output = `⚠️ **API Rate Limit Reached**\n\nThe Gemini API has temporarily limited requests and local fallback was unavailable. This usually means:\n- Daily free-tier quota has been exhausted\n- Too many requests in a short period\n\n**What to do:**\n1. Wait a few minutes and try again\n2. Check your API key's quota at [Google AI Studio](https://aistudio.google.com/)\n3. Consider upgrading to a paid tier for higher limits\n\n*Task: "${description}"*`;
              model_used = "gemini-2.5-flash (rate-limited, local fallback failed)";
            }
          }
        } else {
          // ================================================================
          // LOCAL EXECUTION — Ollama (3B / 7B Coder / 9B)
          // ================================================================
          const endpoint = config.ollama?.endpoint || "http://localhost:11434";
          const workerModel = config.ollama?.workerModel || "qwen3.5:9b";
          const mediumModel = config.ollama?.mediumWorkerModel || "qwen2.5-coder:7b";
          const lightModel = config.ollama?.lightWorkerModel || "llama3.2:3b";

          // Decide model and whether to augment with web search
          const needsWeb = needs_web || taskNeedsWebSearch({ description, reasoning_type });
          let selectedModel = workerModel;
          let prompt = description;

          if (needsWeb && config.webSearch?.enabled !== false) {
            // ── WEB-AUGMENTED: 3B + DuckDuckGo ──────────────────────────
            selectedModel = lightModel;
            model_used = `${lightModel} + web`;

            const searchQuery = extractSearchQuery(description);
            console.log(`[CHLOQ] Web-augmented task: searching "${searchQuery}"`);

            const results = await searchWeb(searchQuery);
            web_results = results;
            const webContext = formatSearchContext(results, searchQuery);

            // Include conversation history for continuity even in web-augmented tasks
            const history = formatConversationContext(MAX_HISTORY_LOCAL);
            prompt = `${history}${webContext}\n\nBased on the web search results above, answer this task accurately and concisely. Cite sources where relevant.\n\nTask: ${description}`;
            if (partialInput) {
              prompt = `Previous context:\n${partialInput.substring(0, 1500)}\n\n${prompt}`;
            }
          } else {
            // ── STANDARD LOCAL (3B vs 7B Coder vs 9B Heavy) ──────────────
            const complexityVal = complexity || 0;
            const isSimple = complexityVal < 40
              || reasoning_type === 'formatting'
              || reasoning_type === 'summarization'
              || reasoning_type === 'extraction';
            
            if (isSimple) {
              selectedModel = lightModel;
            } else if (reasoning_type === 'simple_code' || (reasoning_type === 'complex_coding' && complexityVal < 70) || (complexityVal >= 40 && complexityVal < 70)) {
              // 7B coder: simple code tasks, mid-complexity coding, or any mid-range task
              selectedModel = mediumModel;
            } else {
              // 9B heavy: high complexity (70+) reasoning, research, complex coding
              selectedModel = workerModel;
            }
            
            model_used = selectedModel;
            prompt = buildSynthesisPrompt(partialInput, description, MAX_CONTEXT_LOCAL, MAX_HISTORY_LOCAL);
          }

          // Build context-aware system prompt
          const hasHistory = conversationHistory && conversationHistory.length > 0;
          const systemPrompt = needsWeb
            ? `You are a research assistant. You have been given web search results.${hasHistory ? ' You also have conversation history for context — use it to understand what the user is referring to.' : ''} Synthesize web results into a clear, accurate, concise response. Cite sources. No fluff.`
            : `You are a helpful assistant.${hasHistory ? ' You have conversation history — maintain continuity and refer back to prior exchanges when relevant.' : ''} Answer the task directly and concisely. No preamble, no fluff.`;

          try {
            // Quick ping — is Ollama running?
            const pingCheck = await fetch(`${endpoint}/api/tags`, {
              signal: AbortSignal.timeout(3000)
            }).catch(() => null);

            if (!pingCheck || !pingCheck.ok) {
              throw new Error('Ollama is not running');
            }

            console.log(`[CHLOQ] Executing local task ${taskId} on ${selectedModel}${needsWeb ? ' (web-augmented)' : ''}${hasHistory ? ' (with history)' : ''}`);

            const response = await fetch(`${endpoint}/api/generate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: selectedModel,
                prompt: prompt,
                system: systemPrompt,
                options: { temperature: needsWeb ? 0.3 : 0.5, num_predict: 1024 },
                stream: false
              }),
              signal: AbortSignal.timeout(120000)
            });

            if (response.ok) {
              const data = await response.json();
              output = data.response;
              if (!model_used) model_used = selectedModel;
            } else {
              throw new Error(`Ollama status ${response.status}`);
            }
          } catch (e) {
            console.warn(`[CHLOQ] Local execution failed (${selectedModel}): ${e.message}`);

            // Fallback to Gemini — MUST include partialInput so compile tasks work
            if (apiKey) {
              console.log(`[CHLOQ] Falling back to Gemini for task ${taskId}${hasHistory ? ' (with history)' : ''}`);
              try {
                // Use web context if available, otherwise use prior task outputs
                let fallbackPrompt;
                if (needsWeb && web_results?.length > 0) {
                  fallbackPrompt = `${formatSearchContext(web_results, description)}\n\nTask: ${description}`;
                } else {
                  // This is the critical fix: compile tasks get their prior outputs
                  fallbackPrompt = buildSynthesisPrompt(partialInput, description, MAX_CONTEXT_CLOUD, MAX_HISTORY_CLOUD);
                }

                // Build multi-turn fallback contents with conversation history
                const fallbackContents = [];
                if (conversationHistory && conversationHistory.length > 0) {
                  let budget = MAX_HISTORY_CLOUD;
                  const turns = [];
                  for (let i = conversationHistory.length - 1; i >= 0; i--) {
                    const h = conversationHistory[i];
                    if (budget - h.content.length < 0) break;
                    budget -= h.content.length;
                    turns.unshift(h);
                  }
                  for (const h of turns) {
                    fallbackContents.push({
                      role: h.role === 'user' ? 'user' : 'model',
                      parts: [{ text: h.content }]
                    });
                  }
                }
                fallbackContents.push({ role: 'user', parts: [{ text: fallbackPrompt }] });

                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ contents: fallbackContents })
                });

                if (response.ok) {
                  const data = await response.json();
                  output = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response from fallback.";
                  model_used = `${selectedModel} → gemini-2.5-flash`;
                } else {
                  const fallbackStatus = response.status;
                  const fallbackErr = await response.json().catch(() => ({}));
                  const fallbackMsg = fallbackErr.error?.message || '';
                  if (fallbackStatus === 429 || fallbackMsg.toLowerCase().includes('quota') || fallbackMsg.toLowerCase().includes('rate limit') || fallbackMsg.toLowerCase().includes('resource exhausted')) {
                    output = `⚠️ **API Rate Limit Reached**\n\nGemini API quota exhausted. Wait a few minutes or check your quota at [Google AI Studio](https://aistudio.google.com/).\n\n*Task: "${description}"*`;
                    model_used = `${selectedModel} → gemini-2.5-flash (rate-limited)`;
                  } else {
                    throw new Error('Gemini fallback also failed');
                  }
                }
              } catch (fallbackErr) {
                output = `[FALLBACK FAILED] Both local (${selectedModel}) and cloud failed. Error: ${e.message}`;
                model_used = "none";
              }
            } else {
              output = `[OFFLINE] Ollama is offline and no API key provided. Task: "${description}"`;
              model_used = "none";
            }
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          taskId, 
          hub, 
          output, 
          model_used,
          web_augmented: !!web_results?.length
        }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // =========================================================================
  // API Endpoints: Key Management (Part B — Secure Key Storage)
  // Keys are stored encrypted in keys.enc; never echoed back in full.
  // NOTE: No auth/CSRF protection — acceptable for localhost-only single-user use; same category as no-HTTPS.
  // =========================================================================

  if (req.method === 'POST' && req.url === '/api/keys/add') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const provider = payload.provider || 'gemini';
        const key = payload.key;
        if (!key || typeof key !== 'string' || key.trim() === '') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Key must be a non-empty string.' }));
          return;
        }
        const result = addKey(provider, key);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/keys/remove') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const provider = payload.provider || 'gemini';
        const index = parseInt(payload.index, 10);
        if (isNaN(index) || index < 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Index must be a non-negative integer.' }));
          return;
        }
        const result = removeKey(provider, index);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/api/keys/list') {
    try {
      const geminiKeys = listKeys('gemini');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      // SECURITY: Only masked keys are ever returned — never full keys
      res.end(JSON.stringify({ gemini: geminiKeys }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Static File Serving
  let filePath = path.join(PUBLIC_DIR, req.url === '/' ? 'index.html' : req.url);
  
  // Guard against directory traversal
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType });
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`CHLOQ 2.0 Web Application running at http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[CHLOQ] Port ${PORT} is already in use. Kill the existing process or use a different port.`);
  } else {
    console.error(`[CHLOQ] Server error: ${err.message}`);
  }
  process.exit(1);
});
