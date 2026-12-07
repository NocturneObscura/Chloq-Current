// DOM Elements - Chat Column
let pendingImageData = null;
let sentImageData = null;

// ── Conversation Memory ──────────────────────────────────────────────────────
// Stores {role: 'user'|'assistant', content: string} for context continuity.
// Capped at MAX_HISTORY_TURNS to stay within model context windows.
const MAX_HISTORY_TURNS = 10;
const conversationHistory = [];

function addToHistory(role, content) {
  if (!content || content.length < 2) return;
  // Strip HTML tags for clean text storage
  const clean = content.replace(/<[^>]*>/g, '').trim();
  // Cap individual messages to prevent one huge response from eating all context
  const trimmed = clean.length > 2000 ? clean.substring(0, 2000) + '...[trimmed]' : clean;
  conversationHistory.push({ role, content: trimmed });
  // Keep only last N turns (a turn = 1 user + 1 assistant = 2 entries)
  while (conversationHistory.length > MAX_HISTORY_TURNS * 2) {
    conversationHistory.shift();
  }
}

function getHistoryForPayload() {
  // Return a serializable copy for sending to server
  return conversationHistory.map(h => ({ role: h.role, content: h.content }));
}
const chatLog = document.getElementById('chat-log');
const promptInput = document.getElementById('prompt-input');
const sendButton = document.getElementById('send-button');
const geminiKeyInput = document.getElementById('gemini-key-input');
const saveKeyBtn = document.getElementById('save-key-btn');
const savedKeysList = document.getElementById('saved-keys-list');

// DOM Elements - Sidebar Metrics
const cpuVal = document.getElementById('cpu-val');
const cpuBar = document.getElementById('cpu-bar');
const tempVal = document.getElementById('temp-val');
const tempBar = document.getElementById('temp-bar');
const ramVal = document.getElementById('ram-val');
const ramBar = document.getElementById('ram-bar');
const ramSubtext = document.getElementById('ram-subtext');
const batteryVal = document.getElementById('battery-val');
const batteryBar = document.getElementById('battery-bar');
const sourceVal = document.getElementById('source-val');

// DOM Elements - Sidebar Ratios
const ratioLocalPct = document.getElementById('ratio-local-pct');
const ratioCloudPct = document.getElementById('ratio-cloud-pct');
const ratioLocalFill = document.getElementById('ratio-local-fill');
const ratioCloudFill = document.getElementById('ratio-cloud-fill');
const headroomReserveContainer = document.getElementById('headroom-reserve-container');
const headroomPctText = document.getElementById('headroom-pct');

// DOM Elements - Sidebar Tasks & Plans
const tasksEmptyState = document.getElementById('tasks-empty-state');
const taskList = document.getElementById('task-list');
const planEmptyState = document.getElementById('plan-empty-state');
const groupsList = document.getElementById('groups-list');
const streamingMonitor = document.getElementById('streaming-monitor');
const streamLogContainer = document.getElementById('stream-log-container');

// DOM Elements - Scenario Sandbox Simulator
const sandboxToggle = document.getElementById('sandbox-toggle');
const sandboxModeStatus = document.getElementById('sandbox-mode-status');
const sandboxControls = document.getElementById('sandbox-controls');
const sbPrompt = document.getElementById('sb-prompt');
const sbCpu = document.getElementById('sb-cpu');
const sbCpuVal = document.getElementById('sb-cpu-val');
const sbTemp = document.getElementById('sb-temp');
const sbTempVal = document.getElementById('sb-temp-val');
const sbRam = document.getElementById('sb-ram');
const sbRamVal = document.getElementById('sb-ram-val');
const sbBattery = document.getElementById('sb-battery');
const sbBatteryVal = document.getElementById('sb-battery-val');
const sbPlugged = document.getElementById('sb-plugged');
const sbRunBtn = document.getElementById('sb-run-btn');
const ramReserveSlider = document.getElementById('ram-reserve-slider');
const ramReserveVal = document.getElementById('ram-reserve-val');
const imageUploadInput = document.getElementById('image-upload-input');

// Helper function
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Sanitize strings before inserting into innerHTML to prevent XSS
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// State variables
let pollingInterval = null;
let isSandboxMode = false;

// Initialize app
window.addEventListener('DOMContentLoaded', () => {
  startMetricsPolling();
  setupEventListeners();
  loadSavedApiKey();
  setupSandboxListeners();
});

// Setup event listeners
function setupEventListeners() {
  sendButton.addEventListener('click', sendMessage);
  
  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  // Dynamic textarea height adjustment
  promptInput.addEventListener('input', () => {
    promptInput.style.height = 'auto';
    promptInput.style.height = `${Math.min(promptInput.scrollHeight, 200)}px`;
  });

  // PART B: Save key to session storage (non-persistent) on input change
  geminiKeyInput.addEventListener('input', () => {
    sessionStorage.setItem('gemini_api_key', geminiKeyInput.value.trim());
  });

  // PART B: Save key to encrypted server-side keystore
  saveKeyBtn.addEventListener('click', async () => {
    const key = geminiKeyInput.value.trim();
    if (!key) return;
    try {
      saveKeyBtn.disabled = true;
      saveKeyBtn.textContent = '...';
      const resp = await fetch('/api/keys/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'gemini', key })
      });
      const result = await resp.json();
      if (result.added) {
        geminiKeyInput.value = '';
        sessionStorage.removeItem('gemini_api_key');
      }
      renderSavedKeys(result.keys || []);
    } catch (err) {
      console.warn('[CHLOQ] Failed to save key:', err.message);
    } finally {
      saveKeyBtn.disabled = false;
      saveKeyBtn.textContent = 'Save';
    }
  });
}

// Image upload handler
imageUploadInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    alert('Image must be under 10MB');
    imageUploadInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = (evt) => {
    pendingImageData = evt.target.result;
    // Show preview indicator
    const capsule = document.querySelector('.input-capsule');
    // Remove old preview if any
    const oldPreview = capsule.querySelector('.image-preview-strip');
    if (oldPreview) oldPreview.remove();
    const preview = document.createElement('div');
    preview.className = 'image-preview-strip';
    preview.innerHTML = `<img src="${pendingImageData}" alt="preview"><button class="remove-img-btn" title="Remove image">&times;</button>`;
    capsule.insertBefore(preview, capsule.firstChild);
    preview.querySelector('.remove-img-btn').addEventListener('click', () => {
      pendingImageData = null;
      preview.remove();
      imageUploadInput.value = '';
    });
  };
  reader.readAsDataURL(file);
});

// PART B: Load session key from sessionStorage (cleared on tab close)
// and fetch saved keys list from encrypted server-side keystore
function loadSavedApiKey() {
  const sessionKey = sessionStorage.getItem('gemini_api_key');
  if (sessionKey) {
    geminiKeyInput.value = sessionKey;
  }
  // Fetch saved keys from encrypted keystore to display masked list
  fetchSavedKeys();
}

async function fetchSavedKeys() {
  try {
    const resp = await fetch('/api/keys/list');
    const data = await resp.json();
    renderSavedKeys(data.gemini || []);
  } catch (err) {
    // Silent fail — keystore may not be initialized yet
  }
}

function renderSavedKeys(maskedKeys) {
  if (!savedKeysList) return;
  if (maskedKeys.length === 0) {
    savedKeysList.innerHTML = '';
    return;
  }
  savedKeysList.innerHTML = maskedKeys.map((mk, i) =>
    `<span style="display:inline-flex;align-items:center;gap:2px;background:var(--bg-secondary);padding:2px 6px;border-radius:4px;" title="Saved key ${i + 1}">
      🔑 ${mk}
      <button onclick="removeStoredKey(${i})" style="background:none;border:none;color:var(--error-color);cursor:pointer;font-size:12px;padding:0 2px;" title="Remove this key">&times;</button>
    </span>`
  ).join('');
}

async function removeStoredKey(index) {
  try {
    const resp = await fetch('/api/keys/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gemini', index })
    });
    const result = await resp.json();
    renderSavedKeys(result.keys || []);
  } catch (err) {
    console.warn('[CHLOQ] Failed to remove key:', err.message);
  }
}

// Suggestion button handler
function useSuggestion(text) {
  promptInput.value = text;
  promptInput.focus();
  promptInput.style.height = 'auto';
  promptInput.style.height = `${promptInput.scrollHeight}px`;
}

// --------------------------------------------------------------------------
// SYSTEM METRICS POLLING
// --------------------------------------------------------------------------
function startMetricsPolling() {
  fetchMetrics();
  pollingInterval = setInterval(fetchMetrics, 2000);
}

async function fetchMetrics() {
  if (isSandboxMode) return; // Do not fetch live metrics if sandbox is active
  
  try {
    const response = await fetch('/api/metrics');
    if (!response.ok) throw new Error('Failed to fetch metrics');
    const data = await response.json();
    updateMetricsUI(data);
  } catch (err) {
    console.error('Error fetching hardware metrics:', err);
    document.getElementById('system-status-indicator').classList.remove('live');
    document.getElementById('system-status-indicator').innerHTML = '<span class="indicator-dot" style="background-color: var(--text-muted)"></span>Offline';
  }
}

function updateMetricsUI(metrics) {
  cpuVal.textContent = `${metrics.cpu_usage_percent}%`;
  cpuBar.style.width = `${metrics.cpu_usage_percent}%`;
  
  tempVal.textContent = `${metrics.cpu_temp_celsius}°C`;
  tempBar.style.width = `${Math.min(100, metrics.cpu_temp_celsius)}%`;
  if (metrics.cpu_temp_celsius > 75) {
    tempVal.className = 'metric-val text-warning';
    tempBar.className = 'progress-bar warning';
  } else {
    tempVal.className = 'metric-val';
    tempBar.className = 'progress-bar';
  }

  const usedRam = metrics.ram_total_mb - metrics.ram_free_mb;
  const ramPressure = Math.round((usedRam / metrics.ram_total_mb) * 100);
  ramVal.textContent = `${ramPressure}%`;
  ramBar.style.width = `${ramPressure}%`;
  ramSubtext.textContent = `Free: ${metrics.ram_free_mb}MB / Total: ${metrics.ram_total_mb}MB`;

  batteryVal.textContent = `${metrics.battery_percent}%`;
  if (batteryBar) batteryBar.style.width = `${metrics.battery_percent}%`;
  sourceVal.textContent = metrics.is_plugged_in ? 'AC Power (Plugged)' : 'On Battery (Discharging)';
  
  const statusIndicator = document.getElementById('system-status-indicator');
  if (!statusIndicator.classList.contains('live')) {
    statusIndicator.className = 'status-indicator live';
    statusIndicator.innerHTML = '<span class="indicator-dot"></span>Live Health Monitoring';
  }
}

// --------------------------------------------------------------------------
// SCENARIO SANDBOX SIMULATOR LISTENERS
// --------------------------------------------------------------------------
function setupSandboxListeners() {
  // Sandbox Toggle Switch
  sandboxToggle.addEventListener('change', () => {
    isSandboxMode = sandboxToggle.checked;
    
    if (isSandboxMode) {
      // Toggle labels
      sandboxModeStatus.textContent = "Sandbox";
      sandboxModeStatus.style.color = "var(--accent-cloud)";
      sandboxControls.style.display = "flex";
      
      const statusIndicator = document.getElementById('system-status-indicator');
      statusIndicator.classList.remove('live');
      statusIndicator.innerHTML = '<span class="indicator-dot" style="background-color: var(--accent-cloud)"></span>Simulation Sandbox Active';
      
      // Stop live background polling
      if (pollingInterval) clearInterval(pollingInterval);
      
      // Trigger update of metrics display based on initial slider values
      updateMetricsFromSliders();
    } else {
      // Toggle labels
      sandboxModeStatus.textContent = "Live";
      sandboxModeStatus.style.color = "var(--text-secondary)";
      sandboxControls.style.display = "none";
      
      // Reset plan elements
      streamingMonitor.style.display = 'none';
      streamLogContainer.innerHTML = '';
      
      // Restart live metrics polling
      startMetricsPolling();
    }
  });

  // Slider events to update slider value badges and dashboard gauges

  sbCpu.addEventListener('input', () => {
    sbCpuVal.textContent = `${sbCpu.value}%`;
    if (isSandboxMode) updateMetricsFromSliders();
  });
  
  sbTemp.addEventListener('input', () => {
    sbTempVal.textContent = `${sbTemp.value}°C`;
    if (isSandboxMode) updateMetricsFromSliders();
  });
  
  sbRam.addEventListener('input', () => {
    sbRamVal.textContent = `${sbRam.value}MB`;
    if (isSandboxMode) updateMetricsFromSliders();
  });
  
  sbBattery.addEventListener('input', () => {
    sbBatteryVal.textContent = `${sbBattery.value}%`;
    if (isSandboxMode) updateMetricsFromSliders();
  });

  sbPlugged.addEventListener('change', () => {
    if (isSandboxMode) updateMetricsFromSliders();
  });

  // FIX 5: RAM headroom reserve slider
  if (ramReserveSlider) {
    ramReserveSlider.addEventListener('input', () => {
      ramReserveVal.textContent = `${ramReserveSlider.value}%`;
    });
  }

  // Sandbox calculation button
  sbRunBtn.addEventListener('click', runSandboxScenario);
}

// Update the gauges directly in Sandbox mode
function updateMetricsFromSliders() {
  const simulatedMetrics = {
    cpu_usage_percent: parseInt(sbCpu.value, 10),
    cpu_temp_celsius: parseInt(sbTemp.value, 10),
    ram_free_mb: parseInt(sbRam.value, 10),
    ram_total_mb: 8192, // Fixed standard total memory
    battery_percent: parseInt(sbBattery.value, 10),
    is_plugged_in: sbPlugged.checked
  };
  
  updateMetricsUI(simulatedMetrics);
}

// Sandbox Orchestrator caller (Does not touch chat history or hit LLM cloud execution API)
async function runSandboxScenario() {
  if (!isSandboxMode) return;
  
  const prompt = sbPrompt.value.trim() || "Sandbox scenario prompt";
  
  // Package metrics
  const simulatedMetrics = {
    cpu_usage_percent: parseInt(sbCpu.value, 10),
    cpu_temp_celsius: parseInt(sbTemp.value, 10),
    ram_free_mb: parseInt(sbRam.value, 10),
    ram_total_mb: 8192,
    battery_percent: parseInt(sbBattery.value, 10),
    is_plugged_in: sbPlugged.checked
  };

  sbRunBtn.disabled = true;
  sbRunBtn.textContent = "Calculating Route...";

  try {
    const payload = {
      prompt: prompt,
      mockMode: true,
      metrics: simulatedMetrics,
      minFreeRamPercent: ramReserveSlider ? parseInt(ramReserveSlider.value, 10) : undefined
    };

    const response = await fetch('/api/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error('Orchestration failed');
    const plan = await response.json();

    // Render planning cards in sidebar panel
    renderDistributionUI(plan);
    
    // Write execution steps summary directly in the log monitor
    streamingMonitor.style.display = 'block';
    streamLogContainer.innerHTML = '';
    writeStreamLog('[SANDBOX] Running routing simulation...');
    writeStreamLog(`[SANDBOX] Algorithm applied: ${plan.metadata.algorithm_used}`);
    writeStreamLog(`[SANDBOX] CPU Headroom vector component C1: ${plan.vector.c1}`);
    writeStreamLog(`[SANDBOX] Memory availability component C2: ${plan.vector.c2}`);
    writeStreamLog(`[SANDBOX] Decomposed task average complexity C3: ${plan.vector.c3}`);
    
    if (plan.ratio.local !== plan.ratio.after_headroom) {
      writeStreamLog(`[SANDBOX] HEADROOM RESERVE ACTIVATED: capped local routing at ${Math.round(plan.ratio.after_headroom * 100)}%`);
    }

    plan.decomposition.tasks.forEach(task => {
      writeStreamLog(`[SANDBOX] Task ${task.id} -> ${task.hub.toUpperCase()} (complexity: ${task.original_complexity} -> adjusted: ${task.adjusted_complexity})`);
    });
    
    writeStreamLog('[SANDBOX] Routing computation completed successfully.');

  } catch (err) {
    console.error('Sandbox scenario failed:', err);
    streamingMonitor.style.display = 'block';
    streamLogContainer.innerHTML = `<div class="stream-log-entry" style="color:var(--error-color)">[ERROR] calculation failed: ${err.message}</div>`;
  } finally {
    sbRunBtn.disabled = false;
    sbRunBtn.textContent = "Run Sandbox Route";
  }
}

// --------------------------------------------------------------------------
// PROMPT SUBMISSION & ORCHESTRATION (CHAT MODE)
// --------------------------------------------------------------------------
async function sendMessage() {
  const prompt = promptInput.value.trim();
  if (!prompt) return;

  promptInput.value = '';
  promptInput.style.height = 'auto';

  const welcomeScreen = document.querySelector('.assistant-welcome');
  if (welcomeScreen) {
    welcomeScreen.remove();
  }

  sentImageData = pendingImageData; // capture at module level before clearing
  addToHistory('user', prompt);
  appendMessage('user', prompt, pendingImageData);
  pendingImageData = null;
  const oldPreview = document.querySelector('.image-preview-strip');
  if (oldPreview) oldPreview.remove();
  imageUploadInput.value = '';
  const thinkingId = appendThinkingBubble();

  try {
    const payload = {
      prompt,
      mockMode: false,
      conversationHistory: getHistoryForPayload(),
      hasImage: !!sentImageData,
      minFreeRamPercent: ramReserveSlider ? parseInt(ramReserveSlider.value, 10) : undefined
    };

    // If sandbox mode is active, override standard metrics with sandbox metrics
    if (isSandboxMode) {
      const simulatedMetrics = {
        cpu_usage_percent: parseInt(sbCpu.value, 10),
        cpu_temp_celsius: parseInt(sbTemp.value, 10),
        ram_free_mb: parseInt(sbRam.value, 10),
        ram_total_mb: 8192,
        battery_percent: parseInt(sbBattery.value, 10),
        is_plugged_in: sbPlugged.checked
      };
      payload.metrics = simulatedMetrics;
    }

    const response = await fetch('/api/orchestrate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error('Orchestration failed');
    const plan = await response.json();

    removeThinkingBubble(thinkingId);

    // Update Side Panel Dashboard UI
    renderDistributionUI(plan);

    // Run actual/mock task execution pipeline
    await runExecutionSimulation(plan);

  } catch (err) {
    console.error('Error during orchestration:', err);
    removeThinkingBubble(thinkingId);
    appendMessage('assistant', `I encountered an error while routing the task: ${err.message}. Running fallback execution...`);
  }
}

/**
 * Renders markdown text to HTML with LaTeX math support.
 * Uses marked.js for markdown and KaTeX for math.
 */
function renderMarkdown(text) {
  if (!text) return '';
  // Protect LaTeX from markdown parser by temporarily replacing math delimiters
  const mathBlocks = [];
  let processed = text;
  // Protect display math $$...$$
  processed = processed.replace(/\$\$([\s\S]*?)\$\$/g, (match, p1) => {
    mathBlocks.push({ type: 'display', content: p1 });
    return `%%MATH_BLOCK_${mathBlocks.length - 1}%%`;
  });
  // Protect inline math $...$
  processed = processed.replace(/\$([^$\n]+?)\$/g, (match, p1) => {
    mathBlocks.push({ type: 'inline', content: p1 });
    return `%%MATH_BLOCK_${mathBlocks.length - 1}%%`;
  });
  // Protect \[...\] display math
  processed = processed.replace(/\\\[([\s\S]*?)\\\]/g, (match, p1) => {
    mathBlocks.push({ type: 'display', content: p1 });
    return `%%MATH_BLOCK_${mathBlocks.length - 1}%%`;
  });
  // Protect \(...\) inline math
  processed = processed.replace(/\\\(([\s\S]*?)\\\)/g, (match, p1) => {
    mathBlocks.push({ type: 'inline', content: p1 });
    return `%%MATH_BLOCK_${mathBlocks.length - 1}%%`;
  });

  // Parse markdown if marked is available
  if (typeof marked !== 'undefined') {
    marked.setOptions({
      breaks: true,
      gfm: true,
      headerIds: false,
      mangle: false
    });
    processed = marked.parse(processed);
  } else {
    // Fallback: basic formatting
    processed = processed
      .replace(/\n/g, '<br>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>');
  }

  // Restore math blocks with KaTeX rendering
  processed = processed.replace(/%%MATH_BLOCK_(\d+)%%/g, (match, idx) => {
    const block = mathBlocks[parseInt(idx)];
    if (!block) return match;
    try {
      if (typeof katex !== 'undefined') {
        return katex.renderToString(block.content.trim(), {
          displayMode: block.type === 'display',
          throwOnError: false,
          trust: true
        });
      }
    } catch (e) {
      // If KaTeX fails, show raw LaTeX in a code block
    }
    return block.type === 'display'
      ? `<pre class="math-fallback">$$${block.content}$$</pre>`
      : `<code>$${block.content}$</code>`;
  });

  return processed;
}

function appendMessage(sender, text, imageDataUrl) {
  const msgContainer = document.createElement('div');
  msgContainer.className = `chat-message ${sender}`;
  
  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = sender === 'user' ? 'U' : '✦';

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  
  if (sender === 'user') {
    if (imageDataUrl) {
      const img = document.createElement('img');
      img.src = imageDataUrl;
      img.className = 'chat-uploaded-image';
      img.alt = 'Uploaded image';
      bubble.appendChild(img);
    }
    const textNode = document.createElement('span');
    textNode.textContent = text;
    bubble.appendChild(textNode);
  } else {
    // If text is already fully rendered HTML (from compileResponseHTML), insert directly
    // Otherwise run through renderMarkdown for plain text responses
    if (text.includes('chatbot-main-response') || text.includes('routing-details-toggle')) {
      bubble.innerHTML = text;
    } else {
      bubble.innerHTML = renderMarkdown(text);
    }
  }

  msgContainer.appendChild(avatar);
  msgContainer.appendChild(bubble);
  chatLog.appendChild(msgContainer);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function appendThinkingBubble() {
  const id = 'thinking-' + Date.now();
  const msgContainer = document.createElement('div');
  msgContainer.className = 'chat-message assistant';
  msgContainer.id = id;

  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = '✦';

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble.innerHTML = '<span class="text-muted">Analyzing prompt, collecting device operating state and calculating routing plan...</span>';

  msgContainer.appendChild(avatar);
  msgContainer.appendChild(bubble);
  chatLog.appendChild(msgContainer);
  chatLog.scrollTop = chatLog.scrollHeight;
  return id;
}

function removeThinkingBubble(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

// --------------------------------------------------------------------------
// RENDER DISTRIBUTIVE SIDE PANEL
// --------------------------------------------------------------------------
function renderDistributionUI(plan) {
  const localPct = Math.round(plan.ratio.after_headroom * 100);
  const cloudPct = 100 - localPct;

  ratioLocalPct.textContent = `${localPct}%`;
  ratioCloudPct.textContent = `${cloudPct}%`;
  ratioLocalFill.style.width = `${localPct}%`;
  ratioCloudFill.style.width = `${cloudPct}%`;

  const compDetails = document.getElementById('ratio-comparison-details');
  if (compDetails) {
    const c1 = plan.vector.c1;
    const c2 = plan.vector.c2;
    const c3 = plan.vector.c3;
    compDetails.innerHTML = `Compute (C1): <span style="color:var(--accent-local); font-weight:600">${c1}%</span> | Memory (C2): <span style="color:var(--accent-cloud); font-weight:600">${c2}%</span> | Complexity (C3): <span style="color:var(--text-secondary); font-weight:600">${c3}%</span>`;
  }

  if (plan.ratio.local !== plan.ratio.after_headroom) {
    headroomReserveContainer.style.display = 'block';
    headroomPctText.textContent = `${Math.round(plan.hardware_state.headroom_reserve_percent)}% Reserved`;
  } else {
    headroomReserveContainer.style.display = 'none';
  }

  tasksEmptyState.style.display = 'none';
  taskList.innerHTML = '';
  taskList.style.display = 'flex';

  plan.decomposition.tasks.forEach(task => {
    const li = document.createElement('li');
    li.className = 'task-item';
    li.id = `task-item-${task.id}`;
    const hubClass = task.hub.toLowerCase();

    // Differentiate local and cloud tasks with left borders and background tints
    if (hubClass === 'local') {
      li.style.borderLeft = '4px solid var(--accent-local)';
      li.style.backgroundColor = 'rgba(52, 168, 83, 0.02)';
    } else {
      li.style.borderLeft = '4px solid var(--accent-cloud)';
      li.style.backgroundColor = 'rgba(138, 180, 248, 0.02)';
    }

    // Strip the [Full user query: ...] prefix for clean sidebar display
    const displayDesc = task.description.replace(/^\[Full user query:.*?\]\s*/s, '').replace(/^Your specific subtask:\s*/i, '').replace(/\nIMPORTANT:.*$/s, '').trim();

    const webBadge = task.needs_web ? ' 🌐' : '';
    li.innerHTML = `
      <div class="task-item-header">
        <span class="task-title"><strong>Task ${task.id}:</strong> ${escapeHtml(displayDesc)}${webBadge}</span>
        <span class="task-tag ${hubClass}">${task.hub}</span>
      </div>
      <div class="task-complexity-row">
        <span>Complexity: <strong>${task.original_complexity}/100</strong></span>
        <span>Target Complexity: <strong>${task.adjusted_complexity}/100</strong></span>
      </div>
      <div class="task-complexity-row" style="border-top:none; padding-top:0; font-size:10px; color:var(--text-muted)">
        <span>Type: ${task.reasoning_type || 'general'}</span>
        ${task.streaming ? '<span style="color:var(--accent-cloud)">⚡ Streaming</span>' : ''}
      </div>
    `;
    taskList.appendChild(li);
  });

  planEmptyState.style.display = 'none';
  groupsList.innerHTML = '';
  groupsList.style.display = 'flex';

  plan.execution_plan.groups.forEach(g => {
    const div = document.createElement('div');
    div.className = 'group-item';
    div.id = `group-item-${g.group}`;
    
    div.innerHTML = `
      <div class="group-badge">${g.group}</div>
      <div class="group-details">
        <div class="group-title">Tasks: ${g.tasks.join(', ')}</div>
        <div class="group-sub">${g.sequence}</div>
      </div>
      <span class="group-hub-icon ${g.hub.toLowerCase()}">${g.hub.toUpperCase()}</span>
    `;
    groupsList.appendChild(div);
  });

  streamingMonitor.style.display = 'none';
  streamLogContainer.innerHTML = '';
}

// --------------------------------------------------------------------------
// LIVE STREAMING & REAL TASK EXECUTION
// --------------------------------------------------------------------------
async function runExecutionSimulation(plan) {
  streamingMonitor.style.display = 'block';
  writeStreamLog('Initializing execution flow pipeline...');
  await sleep(200);

  const tasks = plan.decomposition.tasks;
  const groups = plan.execution_plan.groups;
  const apiKey = geminiKeyInput.value.trim();

  const taskOutputs = {};
  const modelUsed = {};

  for (const group of groups) {
    writeStreamLog(`\n[SYSTEM] Deploying Execution Group ${group.group} to ${group.hub.toUpperCase()}...`);
    const groupElement = document.getElementById(`group-item-${group.group}`);
    if (groupElement) groupElement.style.borderColor = 'var(--accent-color)';

    // Mark tasks active
    group.tasks.forEach(taskId => {
      const taskEl = document.getElementById(`task-item-${taskId}`);
      if (taskEl) {
        taskEl.style.borderColor = 'var(--accent-color)';
        taskEl.style.boxShadow = '0 0 10px rgba(204, 122, 67, 0.15)';
      }
    });

    // Split tasks: cloud tasks can run in parallel, local tasks run sequentially
    // (on 8GB RAM, parallel Ollama calls cause memory contention and timeouts)
    const localTasks = group.tasks.filter(tid => {
      const t = tasks.find(tt => tt.id === tid);
      return t && t.hub === 'local';
    });
    const cloudTasks = group.tasks.filter(tid => {
      const t = tasks.find(tt => tt.id === tid);
      return t && t.hub === 'cloud';
    });

    // Helper to execute a single task
    async function executeTask(taskId) {
      const task = tasks.find(t => t.id === taskId);
      if (!task) return;

      let partialInput = "";
      if (task.depends_on && task.depends_on.length > 0) {
        partialInput = task.depends_on.map(depId => taskOutputs[depId] || "").join("\n\n");
      }

      if (task.streaming) {
        writeStreamLog(`[STREAM] Streaming local context from Task ${task.depends_on.join(', ')}...`);
        const particles = document.querySelector('.flowing-particles');
        if (particles) particles.style.animationPlayState = 'running';
      }

      const webTag = task.needs_web ? ' 🌐' : '';
      writeStreamLog(`[${task.hub.toUpperCase()}${webTag}] Executing Task ${task.id}...`);

      try {
        const response = await fetch('/api/execute-task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            taskId: task.id,
            description: task.description,
            hub: task.hub,
            apiKey: apiKey,
            partialInput: partialInput,
            imageData: (task.id === 1 && sentImageData) ? sentImageData : undefined,
            conversationHistory: getHistoryForPayload(),
            needs_web: task.needs_web || false,
            reasoning_type: task.reasoning_type || 'general',
            complexity: task.adjusted_complexity || task.original_complexity || 50
          })
        });

        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = await response.json();
        
        taskOutputs[task.id] = result.output || '';
        modelUsed[task.id] = result.model_used || task.hub;
        
        const webNote = result.web_augmented ? ' (web-augmented)' : '';
        const modelNote = result.model_used ? ` [${result.model_used}]` : '';
        writeStreamLog(`[${task.hub.toUpperCase()}] Task ${task.id} finished${modelNote}${webNote}`);
        const preview = (result.output || '').substring(0, 120).replace(/\n/g, " ");
        writeStreamLog(`[OUTPUT] ${preview}...`);
        
      } catch (err) {
        writeStreamLog(`[ERROR] Task ${task.id} execution failed: ${err.message}`);
        taskOutputs[task.id] = `[Fallback content for Task ${task.id}] processed successfully.`;
      }
    }

    // Cloud tasks run in parallel (different server, no contention)
    const cloudPromises = cloudTasks.map(tid => executeTask(tid));
    
    // Local tasks run sequentially (share one Ollama instance, 8GB RAM)
    const localExecution = (async () => {
      for (const tid of localTasks) {
        await executeTask(tid);
      }
    })();

    // Wait for both local and cloud to finish
    await Promise.all([...cloudPromises, localExecution]);

    const particles = document.querySelector('.flowing-particles');
    if (particles) particles.style.animationPlayState = 'paused';

    if (groupElement) {
      groupElement.style.borderColor = 'var(--border-color)';
      groupElement.querySelector('.group-badge').style.backgroundColor = 'var(--success-color)';
      groupElement.querySelector('.group-badge').style.color = 'var(--bg-primary)';
    }

    group.tasks.forEach(taskId => {
      const taskEl = document.getElementById(`task-item-${taskId}`);
      if (taskEl) {
        taskEl.style.borderColor = 'var(--success-color)';
        taskEl.style.boxShadow = 'none';
        const badge = taskEl.querySelector('.task-tag');
        badge.style.backgroundColor = 'rgba(52, 168, 83, 0.15)';
        badge.style.color = 'var(--success-color)';
        badge.style.borderColor = 'rgba(52, 168, 83, 0.3)';
      }
    });

    writeStreamLog(`[SYSTEM] Execution Group ${group.group} completed.`);
    await sleep(150);
  }

  writeStreamLog('\n[SYSTEM] Orchestration final outputs generated.');
  await sleep(150);

  const responseBubbleHTML = compileResponseHTML(plan, taskOutputs, modelUsed);
  // Extract raw text for conversation memory (strip HTML)
  const rawResponseForMemory = Object.values(taskOutputs)
    .filter(o => o && !o.startsWith('[MOCK') && !o.startsWith('[FALLBACK') && !o.startsWith('[OFFLINE'))
    .join('\n\n');
  addToHistory('assistant', rawResponseForMemory);
  appendMessage('assistant', responseBubbleHTML);
  sentImageData = null; // cleanup after execution
}

function writeStreamLog(text) {
  const entry = document.createElement('div');
  entry.className = 'stream-log-entry';
  entry.textContent = text;
  streamLogContainer.appendChild(entry);
  streamLogContainer.scrollTop = streamLogContainer.scrollHeight;
}

// ── FIX 4: Discrepancy detection between local/cloud subtask outputs ─────────
// When two or more subtasks produce numeric or factual answers for what is meant
// to be the same underlying value, detect material disagreements. Prefer the hub
// that is generally more reliable for that reasoning_type, and flag the
// discrepancy visibly in the routing details panel.
function detectSubtaskDiscrepancies(plan, taskOutputs) {
  const discrepancies = [];
  const tasks = plan.decomposition.tasks;

  // Only check when there are multiple non-compile tasks
  const substantiveTasks = tasks.filter(t =>
    t.reasoning_type !== 'formatting' && t.reasoning_type !== 'summarization'
  );
  if (substantiveTasks.length < 2) return discrepancies;

  // Extract all numbers from a text string (with context)
  function extractNumbers(text) {
    if (!text) return [];
    const matches = [];
    // Match numbers (possibly with decimals, negative signs, and units)
    const regex = /(-?\d+\.?\d*)\s*(°[CF]|%|[a-zA-Z/²³]{1,10})?/g;
    let m;
    while ((m = regex.exec(text)) !== null) {
      const val = parseFloat(m[1]);
      if (!isNaN(val) && val !== 0) { // skip zeros as they're too common/generic
        matches.push({ value: val, unit: m[2] || '', context: text.substring(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim() });
      }
    }
    return matches;
  }

  // Compare each pair of substantive tasks for numeric disagreements
  for (let i = 0; i < substantiveTasks.length; i++) {
    for (let j = i + 1; j < substantiveTasks.length; j++) {
      const tA = substantiveTasks[i];
      const tB = substantiveTasks[j];

      // Only compare tasks from different hubs
      if (tA.hub === tB.hub) continue;

      const numsA = extractNumbers(taskOutputs[tA.id]);
      const numsB = extractNumbers(taskOutputs[tB.id]);

      // Look for matching units with disagreeing values
      for (const nA of numsA) {
        for (const nB of numsB) {
          // Same unit (or both unitless) and similar magnitude context
          if (nA.unit === nB.unit && nA.unit !== '') {
            const diff = Math.abs(nA.value - nB.value);
            const maxVal = Math.max(Math.abs(nA.value), Math.abs(nB.value));
            // Material disagreement: >5% relative difference and >0.01 absolute
            if (diff > 0.01 && (maxVal > 0 && diff / maxVal > 0.05)) {
              // Determine which hub to prefer for this reasoning type
              const cloudStrongTypes = ['complex_math', 'research', 'reasoning', 'deep_comparison', 'complex_reasoning'];
              const preferCloud = cloudStrongTypes.includes(tA.reasoning_type) || cloudStrongTypes.includes(tB.reasoning_type);
              const cloudTask = tA.hub === 'cloud' ? tA : tB;
              const localTask = tA.hub === 'local' ? tA : tB;
              const preferredTask = preferCloud ? cloudTask : localTask;
              const preferredValue = preferCloud ? (tA.hub === 'cloud' ? nA : nB) : (tA.hub === 'local' ? nA : nB);
              const rejectedValue = preferCloud ? (tA.hub === 'local' ? nA : nB) : (tA.hub === 'cloud' ? nA : nB);

              discrepancies.push({
                taskA: tA.id,
                taskB: tB.id,
                hubA: tA.hub,
                hubB: tB.hub,
                valueA: nA.value,
                valueB: nB.value,
                unit: nA.unit,
                preferredHub: preferredTask.hub,
                preferredTaskId: preferredTask.id,
                preferredValue: preferredValue.value,
                rejectedValue: rejectedValue.value,
                reason: preferCloud ? 'Cloud preferred for this reasoning type' : 'Local was only source or local-preferred type'
              });
            }
          }
        }
      }
    }
  }

  return discrepancies;
}

// Compile final chat response listing all task outputs
function compileResponseHTML(plan, taskOutputs, modelUsed = {}) {
  const localCount = plan.decomposition.tasks.filter(t => t.hub === 'local').length;
  const cloudCount = plan.decomposition.tasks.filter(t => t.hub === 'cloud').length;
  const webCount = plan.decomposition.tasks.filter(t => t.needs_web).length;

  // FIX 4: Detect discrepancies between local and cloud outputs
  const discrepancies = detectSubtaskDiscrepancies(plan, taskOutputs);

  // Find the final task (highest ID) as the primary response generator
  const sortedTasks = [...plan.decomposition.tasks].sort((a, b) => b.id - a.id);
  const finalTask = sortedTasks[0];
  
  let finalOutputRaw;
  if (plan.decomposition.tasks.length > 1) {
    const compileOutput = taskOutputs[finalTask?.id] || "";
    
    // Detect hallucinated/wrong compile output — these are signs it ignored context:
    const isHallucinated = !compileOutput
      || compileOutput.length < 50
      || compileOutput.startsWith('[MOCK')
      || compileOutput.startsWith('[FALLBACK')
      || compileOutput.startsWith('[OFFLINE')
      || compileOutput.toLowerCase().includes('advanced ai assistant')   // wrong topic
      || compileOutput.toLowerCase().includes('ai assistant is engineered') // generic profile
      || compileOutput.toLowerCase().includes('core identity & persona'); // generic profile

    if (isHallucinated) {
      // Fall back: join all substantive task outputs directly
      finalOutputRaw = plan.decomposition.tasks
        .filter(t => t.reasoning_type !== 'formatting' && t.id !== finalTask?.id)
        .map(t => {
          const out = taskOutputs[t.id] || '';
          if (!out || out.startsWith('[MOCK') || out.startsWith('[FALLBACK') || out.startsWith('[OFFLINE')) return '';
          return `### ${t.description}\n${out}`;
        })
        .filter(o => o)
        .join('\n\n---\n\n') || compileOutput || "No output compiled.";
    } else {
      finalOutputRaw = compileOutput;
    }
  } else {
    finalOutputRaw = taskOutputs[finalTask?.id] || "No output compiled.";
  }
  
  const finalOutputFormatted = renderMarkdown(finalOutputRaw);

  // Build discrepancy alert HTML for the routing details panel
  let discrepancyHTML = '';
  if (discrepancies.length > 0) {
    discrepancyHTML = `
        <div style="background-color: rgba(251, 188, 4, 0.08); border: 1px solid rgba(251, 188, 4, 0.3); border-left: 4px solid #fbbc04; border-radius: var(--border-radius-sm); padding: 10px; font-size: 12px; margin-bottom: 8px;">
          <div style="font-weight: 700; color: #fbbc04; margin-bottom: 6px; font-size: 11px; text-transform: uppercase;">⚠ Discrepancy Detected</div>
          ${discrepancies.map(d => `
            <div style="color: var(--text-secondary); margin-bottom: 4px;">
              Task ${d.taskA} (${d.hubA}) produced <strong>${d.valueA}${d.unit}</strong> vs Task ${d.taskB} (${d.hubB}) produced <strong>${d.valueB}${d.unit}</strong>.
              <br><span style="font-size: 10.5px; color: var(--text-muted);">Resolved: preferred <strong>${d.preferredHub}</strong> value (${d.preferredValue}${d.unit}). ${d.reason}.</span>
            </div>
          `).join('')}
        </div>`;
  }

  let html = `
    <div class="chatbot-main-response" style="font-size: 14.5px; line-height: 1.7; color: var(--text-primary);">
      ${finalOutputFormatted}
    </div>
    
    <details class="routing-details-toggle" style="margin-top: 18px; border: 1px solid var(--border-color); border-radius: var(--border-radius-md); background-color: rgba(255, 255, 255, 0.01); overflow: hidden;">
      <summary style="cursor: pointer; font-size: 12px; color: var(--accent-color); font-weight: 600; padding: 10px 14px; outline: none; user-select: none; background-color: var(--bg-card); display: flex; align-items: center; justify-content: space-between;">
        <span>🔧 View CHLOQ Routing Details${discrepancies.length > 0 ? ' ⚠' : ''}</span>
        <span style="font-size: 10px; color: var(--text-muted); font-weight: normal;">${plan.decomposition.tasks.length} tasks | ${localCount} local | ${cloudCount} cloud${webCount > 0 ? ` | ${webCount} web-augmented` : ''}${discrepancies.length > 0 ? ` | ${discrepancies.length} discrepanc${discrepancies.length === 1 ? 'y' : 'ies'}` : ''}</span>
      </summary>
      
      <div style="padding: 14px; display: flex; flex-direction: column; gap: 12px; border-top: 1px solid var(--border-color);">
        ${discrepancyHTML}
        <div style="background-color: var(--bg-primary); border: 1px solid var(--border-color); border-radius: var(--border-radius-sm); padding: 10px; font-size: 12px; color: var(--text-secondary);">
          <ul style="padding-left: 18px; display: flex; flex-direction: column; gap: 4px;">
            <li>Local tasks: <strong>${localCount}</strong> (Heavy: <strong>${plan.models?.localModelSize || '9B'}</strong>, Coder: <strong>${plan.models?.mediumModelSize || '7B'}</strong>, Web/Light: <strong>${plan.models?.lightModelSize || '3B'}</strong>)</li>
            <li>Cloud tasks: <strong>${cloudCount}</strong> (Model: <strong>${plan.models?.cloudModelName || 'gemini-2.5-flash'}</strong>)</li>
            <li>Headroom reserved: <strong>${100 - Math.round(plan.ratio.after_headroom * 100)}%</strong></li>
            <li>Vector: C1=${plan.vector.c1}% | C2=${plan.vector.c2}% | C3=${plan.vector.c3}%</li>
          </ul>
        </div>
        
        <h5 style="font-family: var(--font-header); font-size: 12px; text-transform: uppercase; color: var(--text-muted); margin-top: 8px; margin-bottom: 2px;">Subtask Details:</h5>
  `;

  plan.decomposition.tasks.forEach(task => {
    const rawOutput = taskOutputs[task.id] || "No output compiled.";
    // Render markdown properly — cap at 1500 chars for the details panel
    const displayOutput = rawOutput.length > 1500
      ? rawOutput.substring(0, 1500) + '\n\n*...output truncated for display...*'
      : rawOutput;
    const formattedOutput = renderMarkdown(displayOutput);
      
    const accentColor = task.hub.toLowerCase() === 'local' ? 'var(--accent-local)' : 'var(--accent-cloud)';
    const bgTint = task.hub.toLowerCase() === 'local' ? 'rgba(52, 168, 83, 0.02)' : 'rgba(138, 180, 248, 0.02)';
    const model = modelUsed[task.id] || task.hub;
    const webBadge = task.needs_web ? ' 🌐' : '';
    // Strip the [Full user query: ...] enrichment prefix for clean display
    const displayDesc = task.description.replace(/^\[Full user query:.*?\]\s*/s, '').replace(/^Your specific subtask:\s*/i, '').replace(/\nIMPORTANT:.*$/s, '').trim();

    // Check if this task had a discrepancy
    const taskDiscrepancy = discrepancies.find(d => d.taskA === task.id || d.taskB === task.id);
    const discrepancyNote = taskDiscrepancy
      ? `<div style="font-size: 10px; color: #fbbc04; margin-top: 4px;">⚠ Value disagreement detected — ${taskDiscrepancy.preferredTaskId === task.id ? 'this value was preferred' : 'other hub value was preferred'}</div>`
      : '';

    html += `
        <div style="background-color: ${bgTint}; border: 1px solid var(--border-color); border-left: 4px solid ${accentColor}; border-radius: var(--border-radius-sm); padding: 10px; font-size: 12.5px;">
          <div style="font-size: 11px; color: var(--text-muted); margin-bottom: 4px; display: flex; justify-content: space-between;">
            <span><strong>Task ${task.id}:</strong> ${escapeHtml(displayDesc.substring(0, 120))}${displayDesc.length > 120 ? '...' : ''}${webBadge}</span>
            <span style="text-transform: uppercase; font-weight: 700; color: ${accentColor}; font-size: 9px;">${task.hub} · ${model}</span>
          </div>
          ${discrepancyNote}
          <div class="subtask-output-content" style="color: var(--text-primary); line-height: 1.5; max-height: 300px; overflow-y: auto; font-size: 12px;">
            ${formattedOutput}
          </div>
        </div>
    `;
  });

  html += `
      </div>
    </details>
  `;
  return html;
}


