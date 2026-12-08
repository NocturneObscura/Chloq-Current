// DOM Elements - Chat Column
const checkModelsButton=document.getElementById('check-models-button');
const modelInventory=document.getElementById('local-model-inventory');
checkModelsButton?.addEventListener('click',async()=>{
  checkModelsButton.disabled=true;
  modelInventory.textContent='Checking local model availability…';
  try{
    const response=await fetch('/api/models',{signal:AbortSignal.timeout(5000),redirect:'error'});
    if(!response.ok)throw new Error('Model inventory unavailable');
    const status=await response.json();
    const {showModelCapabilities}=await import('./modelCapabilities.js');
    showModelCapabilities(modelInventory,status.capabilities);
  }catch{modelInventory.textContent='Could not check models. No model was loaded; try again.';}
  finally{checkModelsButton.disabled=false;}
});
let pendingImageData = null;
let imageDraftRevision = 0;
let activeImageReader = null;
function cancelImageRead() {
  const reader=activeImageReader;
  activeImageReader=null; // Revoke before abort, which may dispatch callbacks.
  if(reader?.readyState===1)reader.abort();
  sendButton.disabled=conversationBusy;
  document.getElementById('new-conversation-button').disabled=false;
}
let sentImageData = null;
let privateConversation = false;
let privacyToken = null;
let conversationBusy = false;
let activeConversationRun = null;
let searchOutcomeScope = 0;
window.chloqProjectContextChanged=()=>{
  searchOutcomeScope++;
  for(const notice of document.querySelectorAll?.('.search-outcome-notice')??[])notice.remove();
};
const privateModeToggle = document.getElementById('private-mode-toggle');
const privacyStatus = document.getElementById('privacy-status');
const executionModeSelect=document.getElementById('execution-mode-select');
const executionModeStatus=document.getElementById('execution-mode-status');
const allowWebSearch=document.getElementById('allow-web-search');
function announceAnswer(message) {const status=document.getElementById('answer-announcement');if(status)status.textContent=message;}
// Scope transitions revoke Direct Cloud, never an existing Local Only choice.
function revokeDirectCloudChoice() {
  if(executionModeSelect?.value==='cloud')executionModeSelect.value='balanced';
}
function renderExecutionModeControl() {
  const selected=Boolean(window.getProjectMemorySelection?.()?.selection);
  const localOnly=privateConversation||selected;
  if(executionModeSelect){
    executionModeSelect.disabled=localOnly;
    if(localOnly)revokeDirectCloudChoice();
  }
  if(allowWebSearch){
    allowWebSearch.disabled=localOnly||executionModeSelect?.value==='local';
    if(allowWebSearch.disabled)allowWebSearch.checked=false;
  }
  if(privacyStatus)privacyStatus.textContent=privateConversation
    ?'Private: no cloud fallback, no external search, no saved chat. Local failure refuses safely.'
    :selected?'Project reference: local only. No cloud fallback or external search.'
    :executionModeSelect?.value==='local'?'Normal conversation: local only. Web search and cloud fallback are disabled.'
    :'Normal conversation: network access follows the Next request settings.';
  if(executionModeStatus)executionModeStatus.textContent=privateConversation
    ?'Private conversation: local only. Direct cloud is disabled.'
    :selected?'Selected project notes: local only. Direct cloud is disabled.'
    :executionModeSelect?.value==='local'?'Local only: web search and cloud fallback are disabled. Local inference must be available.'
    :executionModeSelect?.value==='cloud'
      ?'Direct cloud: skips local planning; cloud providers only. Requires a cloud key and network. Changes apply to the next request; work already sent keeps its choice.'
      :'Standard routing may use local planning and cloud fallback. Changes apply to the next request.';
}
executionModeSelect?.addEventListener('change',renderExecutionModeControl);
renderExecutionModeControl();
const stopRequestButton=document.getElementById('stop-request-button');
stopRequestButton?.addEventListener('click',stopActiveRequest);
renderStopControl();

function getConversationPrivacyState() {
  return {privateMode:privateConversation,privacyToken};
}

function cancelConversationInteraction(turn) {
  if(!turn?.interaction||turn.cancelSent)return;
  turn.cancelSent=true;
  try {Promise.resolve(fetch('/api/cancel-interaction',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({interaction:turn.interaction,privateMode:turn.privateMode,
      ...(turn.privateMode&&turn.privacyToken?{privacyToken:turn.privacyToken}:{})}),
    redirect:'error',signal:AbortSignal.timeout(5000)})).catch(()=>{});}catch{}
}
function renderStopControl() {
  if(!stopRequestButton)return;
  const enabled=Boolean(activeConversationRun?.active&&!activeConversationRun.finalized);
  stopRequestButton.disabled=!enabled;stopRequestButton.hidden=!enabled;
}
function stopActiveRequest() {
  const turn=activeConversationRun;
  if(!turn||!isActiveConversationRun(turn))return false;
  turn.active=false; // Revoke publication before callbacks or abort listeners.
  if(turn.thinkingId!==undefined)removeThinkingBubble(turn.thinkingId);
  if(turn.sourceToken)window.chloqSearchSources?.endTurn(turn.sourceToken);
  turn.controller?.abort();cancelConversationInteraction(turn);turn.imageData=null;
  // Cleanup callbacks can synchronously replace the active owner.
  if(activeConversationRun!==turn)return true;
  sentImageData=null;activeConversationRun=null;conversationBusy=false;
  sendButton.disabled=Boolean(activeImageReader);
  if(privateModeToggle)privateModeToggle.disabled=false;
  renderStopControl();
  const routing=document.getElementById('routing-center-node');if(routing)routing.className='flow-node center';
  for(const id of ['particles-local','particles-cloud'])document.getElementById(id)?.classList.remove('active');
  announceAnswer('Request stopped. Your current draft is kept.');
  appendMessage('assistant','Cancellation requested. This unfinished request was not added to conversation memory. Earlier messages and your current draft are kept; work already sent may still finish.');
  return true;
}
let conversationResetEpoch=0;
function resetConversation() {
  conversationResetEpoch++;
  window.chloqSearchSources?.reset(); // Revoke before abort callbacks or late responses.
  const old=activeConversationRun;
  if(old){old.active=false;old.controller?.abort();cancelConversationInteraction(old);}
  activeConversationRun=null;conversationBusy=false;sendButton.disabled=false;renderStopControl();
  if(privateModeToggle)privateModeToggle.disabled=false;
  conversationHistory.length=0;conversationContextBlocked=false;contextNotice();
  promptInput.value='';chatLog.innerHTML='';taskList.innerHTML='';groupsList.innerHTML='';streamLogContainer.innerHTML='';
  cancelImageRead();pendingImageData=null;sentImageData=null;imageUploadInput.value='';
  document.querySelector('.image-preview-strip')?.remove();
}
window.chloqMemorySelectionChanged=({enteredLocalReference=false}={})=>{
  revokeDirectCloudChoice();
  const selected=window.getProjectMemorySelection?.()?.selection;
  const keepDraft=enteredLocalReference===true&&!privateConversation&&selected?.enabled===true;
  const draft=keepDraft?promptInput.value:null;
  const identity=keepDraft?JSON.stringify(selected):null;
  const resetEpoch=conversationResetEpoch+1;
  const draftRevision=textDraftRevision;
  resetConversation();
  // Tightening scope can preserve unsent text, never images or sent context.
  // A nested reset or newly edited draft revokes this restoration.
  if(draft!==null&&!privateConversation&&conversationResetEpoch===resetEpoch&&
      textDraftRevision===draftRevision&&JSON.stringify(window.getProjectMemorySelection?.()?.selection)===identity)
    promptInput.value=draft;
  renderExecutionModeControl();
};

function setConversationPrivacy(enabled) {
  revokeDirectCloudChoice();
  resetConversation();
  privateConversation=enabled;privacyToken=null;
  if(privateModeToggle)privateModeToggle.checked=enabled;
  window.chloqMemoryPrivacyChanged?.(getConversationPrivacyState());
  renderExecutionModeControl();
}

function memoryDescriptorMatches(value,memory,expected=null) {
  const selected=memory?.selection;
  return Boolean(value&&selected&&value.policy==='local_only'&&value.projectId===selected.projectId&&value.revision===selected.revision
    &&typeof value.snapshotId==='string'&&/^[a-f0-9]{64}$/.test(value.snapshotId)
    &&(!expected||value.snapshotId===expected.snapshotId)
    &&JSON.stringify(value.noteIds)===JSON.stringify(selected.noteIds)&&JSON.stringify(value.sourceIds)===JSON.stringify(memory.sourceIds)
    &&value.contextBytes===memory.contextBytes&&Number.isInteger(value.snapshotBytes)&&value.snapshotBytes>0&&value.snapshotBytes<=4096);
}
const memoryRefusals={
  MEMORY_CONTEXT_TOO_LARGE:'The selected notes are too large together. Select fewer whole notes; nothing was shortened.',
  MEMORY_SNAPSHOT_TOO_LARGE:'The selected sources are too large. Select fewer whole notes.',
  MEMORY_SNAPSHOT_STALE:'The project reference changed. Reopen the notes and select the current revision.',
  MEMORY_LOCAL_EXECUTION_UNAVAILABLE:'The selected notes require local execution. No eligible local execution is available; no cloud fallback was attempted.',
  MEMORY_CONTEXT_UNSUPPORTED:'This request cannot use the selected notes locally. Web, images and tool shortcuts are not supported with this selection.',
  MEMORY_SNAPSHOT_UNAVAILABLE:'The selected project reference is unavailable. Reopen its notes; storage recovery may be required.',
  MEMORY_REFERENCE_UNCONFIRMED:'The response did not confirm the selected project reference. It was not accepted.'
};
function memoryRefusalMessage(code) {return memoryRefusals[code]??'The selected local-only request could not proceed. Reopen the project notes and select the current revision.';}

// ── Conversation Memory ──────────────────────────────────────────────────────
// Stores {role: 'user'|'assistant', content: string} for context continuity.
// Bounded working history, not verified tokenizer/model context capacity.
const MAX_HISTORY_RECORDS = 20, MAX_HISTORY_BYTES = 16384;
const conversationHistory = [];
let conversationContextBlocked = false;

function contextNotice(message = '') {
  const status = document.getElementById('conversation-context-status');
  if(status){status.textContent=message;status.hidden=!message;}
}
function historyRecord(role, content) {
  if(!['user','assistant'].includes(role)||typeof content!=='string'||!content.trim())return null;
  return {role,content};
}
function historyFits(history) {
  if(history.length>MAX_HISTORY_RECORDS)return false;
  let bytes=0;
  // UTF-8 replacement semantics match TextEncoder/Buffer for lone surrogates.
  // Stop counting as soon as the fixed budget is exceeded.
  for(const record of history)for(const character of record.content){
    const point=character.codePointAt(0);
    bytes+=point<=0x7f?1:point<=0x7ff?2:point<=0xffff?3:4;
    if(bytes>MAX_HISTORY_BYTES)return false;
  }
  return true;
}
function blockConversationContext() {
  conversationContextBlocked=true;
  contextNotice('The latest exchange could not fit in conversation memory. Start a new conversation before continuing. Your displayed answer is still available.');
}
function addToHistory(role, content) {
  const record=historyRecord(role,content);if(!record)return;
  if(conversationContextBlocked||!historyFits([...conversationHistory,record])){blockConversationContext();return;}
  conversationHistory.push(record);
}
function isActiveConversationRun(turn) {
  return turn.active && activeConversationRun === turn && !turn.finalized;
}
function historyForPendingTurn(turn) {
  const history=turn.history.map(h=>({...h})),user=historyRecord('user',turn.prompt);
  if(user)history.push(user);
  if(!historyFits(history))throw new Error('Conversation context limit reached');
  return history;
}
function commitConversationTurn(turn, selection) {
  if(!isActiveConversationRun(turn)||turn.committed||!selection.selectedTaskIds.length)return;
  const user=historyRecord('user',turn.prompt),canonical=historyRecord('assistant',selection.text);
  if(!user||!canonical)return;
  const assistant=historyRecord('assistant',selection.incomplete
    ? selection.notice+'\n\n'+selection.text:selection.text);
  const next=[...conversationHistory,user,assistant];
  if(!historyFits(next)){blockConversationContext();return;}
  conversationHistory.splice(0,conversationHistory.length,...next);turn.committed=true;
}
function getHistoryForPayload() {
  return conversationHistory.map(h=>({role:h.role,content:h.content}));
}
function startFreshConversation() {
  if(activeImageReader)return;
  const draft=promptInput.value,image=pendingImageData;
  resetConversation();privacyToken=null;
  promptInput.value=draft;pendingImageData=image;
  if(image)showImageDraftPreview();
}
document.getElementById('new-conversation-button')?.addEventListener('click',startFreshConversation);
const chatLog = document.getElementById('chat-log');
const promptInput = document.getElementById('prompt-input');
let textDraftRevision = 0;
promptInput.addEventListener('input', () => { textDraftRevision++; });
const sendButton = document.getElementById('send-button');
const geminiKeyInput = document.getElementById('gemini-key-input');
const saveKeyBtn = document.getElementById('save-key-btn');
const savedKeysList = document.getElementById('saved-keys-list');
const keyProvider = document.getElementById('key-provider');
const keyStatus = document.getElementById('key-status');
const reloadKeysBtn=document.getElementById('reload-keys-btn');
const keyRecoveryStatus=document.getElementById('key-recovery-status');
function selectedKeyProvider() { return keyProvider?.value === 'nvidia' ? 'nvidia' : 'gemini'; }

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
const cpuSource = document.getElementById('cpu-source');
const tempSource = document.getElementById('temp-source');
const ramSource = document.getElementById('ram-source');
const batterySource = document.getElementById('battery-source');
const powerSourceMeta = document.getElementById('power-source-meta');
const observedAt = document.getElementById('observed-at');
const loadVal = document.getElementById('load-val');
const swapVal = document.getElementById('swap-val');
const diskVal = document.getElementById('disk-val');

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
let ramReserveExplicit = false;
const ramReserveVal = document.getElementById('ram-reserve-val');
const imageUploadInput = document.getElementById('image-upload-input');
document.getElementById('image-upload-trigger')?.addEventListener('click',()=>imageUploadInput?.click());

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
let metricMode = 0, activeMetricsPoll = null;
let activeSandboxRun = null;

// Initialize app
window.addEventListener('DOMContentLoaded', () => {
  if (privateModeToggle?.checked) setConversationPrivacy(true);
  startMetricsPolling();
  setupEventListeners();
  loadSavedApiKey();
  setupSandboxListeners();
});

// Setup event listeners
function setupEventListeners() {
  keyProvider?.addEventListener('change', fetchSavedKeys);
  reloadKeysBtn?.addEventListener('click',()=>{if(!reloadKeysBtn.disabled)return fetchSavedKeys();});
  if (privateModeToggle) privateModeToggle.addEventListener('change', () => setConversationPrivacy(privateModeToggle.checked));
  document.querySelectorAll('[data-prompt]').forEach(button => button.addEventListener('click', () => useSuggestion(button.dataset.prompt)));
  sendButton.addEventListener('click', sendMessage);
  
  promptInput.addEventListener('keydown', (e) => {
    // Enter can confirm an IME candidate, including a legacy composition event.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      if (!e.repeat) sendMessage();
    }
  });

  // Dynamic textarea height adjustment
  promptInput.addEventListener('input', () => {
    promptInput.style.height = 'auto';
    promptInput.style.height = `${Math.min(promptInput.scrollHeight, 200)}px`;
  });

  // Unsaved keys stay only in the input's memory, not browser storage.

  // PART B: Save key to encrypted server-side keystore
  saveKeyBtn.addEventListener('click', saveStoredKey);
}

function showImageDraftPreview() {
  // Show preview indicator
  const capsule = document.querySelector('.input-capsule');
  if (!capsule) return;
  // Remove old preview if any
  const oldPreview = capsule.querySelector('.image-preview-strip');
  if (oldPreview) oldPreview.remove();
  const preview = document.createElement('div');
  preview.className = 'image-preview-strip';
  preview.innerHTML = `<img src="${pendingImageData}" alt="preview"><button class="remove-img-btn" title="Remove image">&times;</button>`;
  capsule.insertBefore(preview, capsule.firstChild);
  preview.querySelector('.remove-img-btn').addEventListener('click', () => {
    imageDraftRevision++;
    cancelImageRead();
    pendingImageData = null;
    preview.remove();
    imageUploadInput.value = '';
  });
}

function imageInputRefusal(error) {
  contextNotice(error?.code==='IMAGE_INPUT_LIMIT'
    ? 'Images must be 10 MiB or less. Your text draft is kept.'
    : 'Choose a PNG, JPEG, WebP, HEIC or HEIF image with valid image data. Your text draft is kept.');
}
function imageInputContract() {
  const contract=globalThis.chloqImageAttachment;
  if(!contract?.parseImageDataUrl)throw new Error('IMAGE_INPUT_UNAVAILABLE');
  return contract;
}
// Validate the whole selected file before retaining or previewing its data URL.
imageUploadInput.addEventListener('change', (e) => {
  imageDraftRevision++;
  cancelImageRead();pendingImageData=null;
  document.querySelector('.image-preview-strip')?.remove();
  const file=e.target.files[0];if(!file)return;
  let contract;
  try {
    contract=imageInputContract();
    if(!contract.IMAGE_MIME_TYPES.includes(file.type)||!Number.isSafeInteger(file.size)||file.size<=0)
      throw new Error('IMAGE_INPUT_INVALID');
    if(file.size>contract.MAX_IMAGE_BYTES)throw {code:'IMAGE_INPUT_LIMIT'};
  }catch(error){imageUploadInput.value='';imageInputRefusal(error);return;}
  const declaredType=file.type,declaredSize=file.size,reader=new FileReader();
  activeImageReader=reader;sendButton.disabled=true;
  document.getElementById('new-conversation-button').disabled=true;
  const failRead=error=>{
    if(activeImageReader!==reader)return;
    activeImageReader=null;pendingImageData=null;imageUploadInput.value='';
    sendButton.disabled=conversationBusy;
    document.getElementById('new-conversation-button').disabled=false;
    imageInputRefusal(error);
  };
  reader.onload=evt=>{
    if(activeImageReader!==reader)return;
    try {
      const image=contract.parseImageDataUrl(evt.target.result);
      if(!image||image.mimeType!==declaredType||image.byteLength!==declaredSize)throw new Error('IMAGE_INPUT_INVALID');
    }catch(error){failRead(error);return;}
    activeImageReader=null;sendButton.disabled=conversationBusy;
    document.getElementById('new-conversation-button').disabled=false;
    pendingImageData=evt.target.result;showImageDraftPreview();
  };
  reader.onerror=reader.onabort=()=>failRead();
  try{reader.readAsDataURL(file);}catch(error){failRead(error);}
});

// PART B: Load session key from sessionStorage (cleared on tab close)
// and fetch saved keys list from encrypted server-side keystore
function loadSavedApiKey() {
  sessionStorage.removeItem('gemini_api_key');
  localStorage.removeItem('gemini_api_key');
  // Fetch saved keys from encrypted keystore to display masked list
  fetchSavedKeys();
}

// Rendered credential rows are authority for one provider and one captured view.
let keyViewGeneration=0,keyView=null,keyDisplayProvider=null,keyMutation=null,keyListRequest=null,keyRecoveryNeeded=false;
const KEY_UI_DEADLINE_MS=15000;
async function credentialJsonRequest(url,options={}) {
  const controller=new AbortController();let timer;
  const expiry=new Promise((_,reject)=>{timer=setTimeout(()=>{
    reject(Object.assign(new Error('KEY_REQUEST_TIMEOUT'),{code:'KEY_REQUEST_TIMEOUT'}));
    controller.abort(); // Client abort cannot undo an already sent mutation.
  },KEY_UI_DEADLINE_MS);});
  try {
    return await Promise.race([expiry,(async()=>{
      const response=await fetch(url,{...options,signal:controller.signal});
      const data=await response.json();return{response,data};
    })()]);
  } finally{clearTimeout(timer);}
}
const validKeyRevision=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const validMaskedKeys=value=>Array.isArray(value)&&value.every(key=>typeof key==='string');
const ownsKeyView=view=>view&&view.generation===keyViewGeneration&&view.provider===selectedKeyProvider();
function updateKeyControls() {
  if(saveKeyBtn){saveKeyBtn.disabled=Boolean(keyMutation)||keyRecoveryNeeded;saveKeyBtn.textContent=keyMutation?'...':'Save';}
  if(reloadKeysBtn)reloadKeysBtn.disabled=Boolean(keyMutation)||Boolean(ownsKeyView(keyListRequest));
  savedKeysList?.querySelectorAll('[data-key-index]').forEach(button=>{button.disabled=Boolean(keyMutation)||keyRecoveryNeeded||!ownsKeyView(keyView);});
  if(keyRecoveryStatus)keyRecoveryStatus.textContent=keyRecoveryNeeded
    ?'The key request may have completed. Reload saved keys before another change.':'';
}
function requireKeyReload(operation) {
  if(keyMutation!==operation)return;
  keyRecoveryNeeded=true;keyView=null;keyViewGeneration++;
  updateKeyControls();
}
function beginKeyView(provider) {
  const view=Object.freeze({provider,generation:++keyViewGeneration});
  keyView=null;
  if(savedKeysList&&keyDisplayProvider!==provider){savedKeysList.innerHTML='';keyDisplayProvider=null;}
  updateKeyControls();return view;
}
function keyRequestError(response,data) {
  return Object.assign(new Error(typeof data?.error==='string'?data.error:''),{credentialServer:true,status:response.status});
}
function keyFailureMessage(error) {
  if(error?.credentialServer&&error.message==='CHLOQ_KEY_VIEW_STALE')return 'Saved keys changed. Reload and choose the key again. Nothing was removed by this request.';
  if(error?.credentialServer&&/^(Credential store is unreadable;|Credential decryption failed;|CHLOQ master\.key is (missing|invalid))/.test(error.message))return error.message;
  return 'Could not confirm the key operation. Reload saved keys to check before trying again.';
}
async function fetchSavedKeys({preserveStatus=null}={}) {
  const view=beginKeyView(selectedKeyProvider());keyListRequest=view;updateKeyControls();
  try {
    const {response:resp,data}=await credentialJsonRequest('/api/keys/list',{redirect:'error'});
    if(!ownsKeyView(view))return;
    if(!resp.ok)throw keyRequestError(resp,data);
    const keys=data[view.provider];
    if(!validMaskedKeys(keys))throw new Error('KEY_VIEW_UNCONFIRMED');
    if(validKeyRevision(data.revision))keyRecoveryNeeded=false;
    renderSavedKeys(keys,{...view,revision:data.revision});
    if(keyStatus)keyStatus.textContent=preserveStatus??(!validKeyRevision(data.revision)
      ?'Reload saved keys before removing a key; this list has no confirmed revision.'
      :data.store?.profile==='replacement-v2'?'Separate encrypted store active; original preserved.':'');
  } catch(error) {
    if(ownsKeyView(view)&&keyStatus)keyStatus.textContent=keyFailureMessage(error);
  } finally{if(keyListRequest===view)keyListRequest=null;updateKeyControls();}
}
function renderSavedKeys(maskedKeys,view) {
  if(!savedKeysList||!ownsKeyView(view)||!validMaskedKeys(maskedKeys))return;
  keyDisplayProvider=view.provider;
  keyView=validKeyRevision(view.revision)?Object.freeze({...view,count:maskedKeys.length}):null;
  const captured=keyView;
  savedKeysList.innerHTML=maskedKeys.map((mk,i)=>
    `<span style="display:inline-flex;align-items:center;gap:2px;background:var(--bg-secondary);padding:2px 6px;border-radius:4px;" title="Saved key ${i+1}">
      🔑 ${escapeHtml(mk)}
      <button data-key-index="${i}" style="background:none;border:none;color:var(--error-color);cursor:pointer;font-size:12px;padding:0 2px;" title="Remove this key">&times;</button>
    </span>`).join('');
  savedKeysList.querySelectorAll('[data-key-index]').forEach(button=>button.addEventListener('click',()=>removeStoredKey(Number(button.dataset.keyIndex),captured)));
  updateKeyControls();
}
function beginKeyMutation(provider) {
  if(keyMutation||keyRecoveryNeeded)return null;
  const operation=beginKeyView(provider);keyMutation=operation;updateKeyControls();return operation;
}
function finishKeyMutation(operation) {
  if(keyMutation===operation){keyMutation=null;updateKeyControls();}
}
async function saveStoredKey() {
  if(keyMutation||keyRecoveryNeeded)return;
  const rawValue=geminiKeyInput.value,key=rawValue.trim(),provider=selectedKeyProvider();
  if(!key)return;
  if((key.startsWith('nvapi-')&&provider!=='nvidia')||(key.startsWith('AIza')&&provider!=='gemini')){
    if(keyStatus)keyStatus.textContent='Key does not match the selected provider.';return;
  }
  const operation=beginKeyMutation(provider);
  try {
    const {response:resp,data:result}=await credentialJsonRequest('/api/keys/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider,key}),redirect:'error'});
    if(!resp.ok)throw keyRequestError(resp,result);
    if(!validKeyRevision(result.revision)||!validMaskedKeys(result.keys)||typeof result.added!=='boolean')throw new Error('KEY_VIEW_UNCONFIRMED');
    if(!ownsKeyView(operation))return;
    if(result.added&&geminiKeyInput.value===rawValue){geminiKeyInput.value='';sessionStorage.removeItem('gemini_api_key');}
    renderSavedKeys(result.keys,{...operation,revision:result.revision});
    if(keyStatus)keyStatus.textContent=`Saved ${provider} key in the separate encrypted store. Original store preserved.`;
  } catch(error) {
    const current=ownsKeyView(operation);requireKeyReload(operation);
    if(current&&keyStatus)keyStatus.textContent=keyFailureMessage(error);
  } finally{finishKeyMutation(operation);}
}
async function removeStoredKey(index,view=keyView) {
  if(keyMutation||keyRecoveryNeeded||!view||view!==keyView||!ownsKeyView(view)||!validKeyRevision(view.revision)
    ||!Number.isSafeInteger(index)||index<0||index>=view.count)return;
  const operation=beginKeyMutation(view.provider);
  try {
    const {response:resp,data:result}=await credentialJsonRequest('/api/keys/remove',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({provider:view.provider,index,expectedRevision:view.revision}),redirect:'error'});
    if(!resp.ok)throw keyRequestError(resp,result);
    if(!validKeyRevision(result.revision)||!validMaskedKeys(result.keys)||result.removed!==true)throw new Error('KEY_VIEW_UNCONFIRMED');
    if(!ownsKeyView(operation))return;
    renderSavedKeys(result.keys,{...operation,revision:result.revision});
    if(keyStatus)keyStatus.textContent='';
  } catch(error) {
    const current=ownsKeyView(operation);
    const stale=error?.credentialServer&&error.status===409&&error.message==='CHLOQ_KEY_VIEW_STALE';
    if(!stale)requireKeyReload(operation);
    if(!current)return;
    const message=keyFailureMessage(error);
    if(keyStatus)keyStatus.textContent=message;
    if(stale)
      await fetchSavedKeys({preserveStatus:message}); // Refresh display only; never replay the deletion.
  } finally{finishKeyMutation(operation);}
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
  if (pollingInterval) clearInterval(pollingInterval);
  fetchMetrics();
  pollingInterval = setInterval(fetchMetrics, 2000);
}

function cancelMetricsPoll() {
  const previous=activeMetricsPoll;
  activeMetricsPoll=null;
  previous?.abort();
}

async function fetchMetrics() {
  if (isSandboxMode || activeMetricsPoll) return;
  const poll=new AbortController(), mode=metricMode;
  activeMetricsPoll=poll;
  const current=()=>activeMetricsPoll===poll && metricMode===mode && !isSandboxMode;
  const deadline=setTimeout(()=>poll.abort(),4500);
  try {
    const response=await fetch('/api/metrics',{signal:poll.signal,redirect:'error'});
    if (!response.ok) throw new Error('Failed to fetch metrics');
    const data=await response.json();
    if (!current() || poll.signal.aborted) return;
    updateMetricsUI(data);
  } catch (err) {
    if (!current()) return;
    updateMetricsUI({});
    console.error('Error fetching hardware metrics:', err);
    const status=document.getElementById('system-status-indicator');
    status.classList.remove('live');
    status.innerHTML='<span class="indicator-dot" style="background-color: var(--text-muted)"></span>Offline';
  } finally {
    clearTimeout(deadline);
    if (activeMetricsPoll===poll) activeMetricsPoll=null;
  }
}

function updateMetricsUI(metrics) {
  const show = (value, suffix = '') => Number.isFinite(value) ? `${value}${suffix}` : '—';
  const sourceLabel = (element, meta) => {
    if (!element) return;
    const state = meta?.status || 'unavailable';
    const origin = meta?.detail || meta?.origin || 'No source';
    element.className = `metric-source ${state}`;
    element.textContent = `${state.toUpperCase()} · ${origin}`;
    element.title = meta?.origin || origin;
  };
  const simulated = metrics.simulated === true;
  const sandboxSource = {status:'simulated',origin:'Sandbox fixture (8 GiB)'};
  const sources = simulated
    ? Object.fromEntries(['cpu_usage','cpu_temperature','memory','battery','power'].map(key=>[key,sandboxSource]))
    : metrics.metric_sources || {};

  cpuVal.textContent = show(metrics.cpu_usage_percent, '%');
  cpuBar.style.width = `${metrics.cpu_usage_percent ?? 0}%`;
  sourceLabel(cpuSource, sources.cpu_usage);
  
  tempVal.textContent = show(metrics.cpu_temp_celsius, '°C');
  tempBar.style.width = `${Number.isFinite(metrics.cpu_temp_celsius) ? Math.min(100, metrics.cpu_temp_celsius) : 0}%`;
  sourceLabel(tempSource, sources.cpu_temperature);
  if (Number.isFinite(metrics.cpu_temp_celsius) && metrics.cpu_temp_celsius > 75) {
    tempVal.className = 'metric-val text-warning';
    tempBar.className = 'progress-bar warning';
  } else {
    tempVal.className = 'metric-val';
    tempBar.className = 'progress-bar';
  }

  const availableRam = Object.hasOwn(metrics,'ram_available_mb') ? metrics.ram_available_mb : metrics.ram_free_mb;
  const totalRam = metrics.ram_total_mb;
  const knownRam = sources.memory?.status !== 'unavailable' &&
    Number.isFinite(totalRam) && totalRam > 0 && Number.isFinite(availableRam) &&
    availableRam >= 0 && availableRam <= totalRam;
  const reportedPressure = metrics.ram_used_percent;
  const ramPressure = knownRam
    ? (Number.isFinite(reportedPressure) && reportedPressure >= 0 && reportedPressure <= 100
      ? reportedPressure : Math.round((1 - availableRam / totalRam) * 100))
    : null;
  ramVal.textContent = show(ramPressure, '%');
  ramBar.style.width = `${ramPressure ?? 0}%`;
  ramSubtext.textContent = `Available: ${knownRam ? show(availableRam, ' MiB') : '—'} / ${knownRam ? show(totalRam, ' MiB') : '—'}`
    + (knownRam ? ` · ${totalRam-availableRam} MiB occupied` : '');
  sourceLabel(ramSource, sources.memory);

  batteryVal.textContent = show(metrics.battery_percent, '%');
  if (batteryBar) batteryBar.style.width = `${metrics.battery_percent ?? 0}%`;
  sourceLabel(batterySource, sources.battery);
  sourceVal.textContent = metrics.is_plugged_in === true ? 'AC power' : metrics.is_plugged_in === false ? 'Battery' : 'Unavailable';
  sourceLabel(powerSourceMeta, sources.power);
  const timestamp=typeof metrics.observed_at==='string'?Date.parse(metrics.observed_at):NaN;
  observedAt.textContent=Number.isFinite(timestamp) ? `Updated ${new Date(timestamp).toLocaleTimeString()}` : 'Timestamp unavailable';
  const facts = {
    'device-cpu-val': simulated ? 'Sandbox' : [
      [metrics.platform === 'win32' ? 'Windows' : metrics.platform === 'linux' ? 'Linux' : metrics.platform === 'darwin' ? 'macOS' : metrics.platform, metrics.architecture].filter(Boolean).join(' '),
      Number.isFinite(metrics.cpu_logical_cores) ? `${metrics.cpu_logical_cores} logical` : '',
      Number.isFinite(metrics.cpu_parallelism) ? `${metrics.cpu_parallelism} available` : ''
    ].filter(Boolean).join(' · ') || '—',
    'host-ram-val': `${show(metrics.host_ram_available_mb, ' MiB')} / ${show(metrics.host_ram_total_mb, ' MiB')}`,
    'memory-limit-val': show(metrics.memory_constraints?.limitMb, ' MiB'),
    'cpu-sample-val': `${show(metrics.cpu_sample?.busy_ms, ' ms')} / ${show(metrics.cpu_sample?.total_ms, ' ms')}`,
    'thermal-zone-val': Number.isFinite(metrics.windows_thermal_zone_celsius) ? `${metrics.windows_thermal_zone_celsius}°C (not CPU)` : '—'
  };
  for (const [id, value] of Object.entries(facts)) document.getElementById(id).textContent = value;
  loadVal.textContent = show(metrics.load_average_1m);
  swapVal.textContent = `${show(metrics.swap_used_mb, ' MiB')} / ${show(metrics.swap_total_mb, ' MiB')}`;
  diskVal.textContent = `${show(metrics.disk_free_gb, ' GiB')} / ${show(metrics.disk_total_gb, ' GiB')}`;

  const statusIndicator = document.getElementById('system-status-indicator');
  if (simulated) {
    statusIndicator.className = 'status-indicator';
    statusIndicator.textContent = 'Simulation · 8 GiB fixture, not this device';
    return;
  }
  const states = Object.values(sources).map(item => item.status);
  const measured = states.filter(state => state === 'measured').length;
  const unavailable = states.filter(state => state === 'unavailable').length;
  statusIndicator.className = `status-indicator ${measured ? 'live' : ''}`;
  statusIndicator.innerHTML = `<span class="indicator-dot"></span>${measured} measured${unavailable ? ` · ${unavailable} unavailable` : ''}`;
}

// --------------------------------------------------------------------------
// SCENARIO SANDBOX SIMULATOR LISTENERS
// --------------------------------------------------------------------------
function setupSandboxListeners() {
  // Sandbox Toggle Switch
  sandboxToggle.addEventListener('change', () => {
    isSandboxMode = sandboxToggle.checked;
    metricMode++;
    cancelMetricsPoll();
    const pending=activeSandboxRun;
    activeSandboxRun=null;
    pending?.abort();
    sbRunBtn.disabled=false;
    sbRunBtn.textContent='Run Sandbox Route';
    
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
      ramReserveExplicit = true;
      ramReserveVal.textContent = `${ramReserveSlider.value}%`;
    });
  }

  // Sandbox calculation button
  sbRunBtn.addEventListener('click', runSandboxScenario);
}

// Update the gauges directly in Sandbox mode
function updateMetricsFromSliders() {
  const simulatedMetrics = {
    simulated:true,
    cpu_usage_percent: parseInt(sbCpu.value, 10),
    cpu_temp_celsius: parseInt(sbTemp.value, 10),
    ram_free_mb: parseInt(sbRam.value, 10),
    ram_total_mb: 8192, // Fixed sandbox example, never live device memory.
    battery_percent: parseInt(sbBattery.value, 10),
    is_plugged_in: sbPlugged.checked
  };
  
  updateMetricsUI(simulatedMetrics);
}

// Sandbox Orchestrator caller (Does not touch chat history or hit LLM cloud execution API)
async function runSandboxScenario() {
  if (!isSandboxMode || activeSandboxRun) return;
  const attempt = new AbortController(), mode = metricMode;
  activeSandboxRun=attempt;
  const ownsResult=()=>isSandboxMode && metricMode===mode && activeSandboxRun===attempt;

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
      privateMode: privateConversation,
      privacyToken: privacyToken || undefined,
      mockMode: true,
      metrics: simulatedMetrics,
      minFreeRamPercent: ramReserveExplicit && ramReserveSlider ? parseInt(ramReserveSlider.value, 10) : undefined
    };

    const response = await fetch('/api/orchestrate', {
      method: 'POST',
      signal: attempt.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error('Orchestration failed');
    const plan = await response.json();
    if (!ownsResult()) return;

    // Render planning cards in sidebar panel
    renderDistributionUI(plan);
    
    // Write execution steps summary directly in the log monitor
    streamingMonitor.style.display = 'block';
    streamLogContainer.innerHTML = '';
    writeStreamLog('[SANDBOX] Running routing simulation...');
    writeStreamLog(`[SANDBOX] Algorithm applied: ${plan.metadata.algorithm_used}`);
    writeStreamLog(`[SANDBOX] Compute pressure component C1: ${plan.vector.c1}`);
    writeStreamLog(`[SANDBOX] Memory availability component C2: ${plan.vector.c2}`);
    writeStreamLog(`[SANDBOX] Maximum task complexity C3: ${plan.vector.c3} (display only; excluded from hardware capacity)`);
    
    if (plan.ratio.local !== plan.ratio.after_headroom) {
      writeStreamLog(`[SANDBOX] HEADROOM RESERVE ACTIVATED: capped local routing at ${Math.round(plan.ratio.after_headroom * 100)}%`);
    }

    plan.decomposition.tasks.forEach(task => {
      writeStreamLog(`[SANDBOX] Task ${task.id} -> ${task.hub.toUpperCase()} (estimated difficulty: ${Number.isFinite(task.original_complexity)?task.original_complexity:'unknown'})`);
    });
    
    writeStreamLog('[SANDBOX] Routing computation completed successfully.');

  } catch (err) {
    if (!ownsResult()) return;
    console.error('Sandbox scenario failed:', err);
    streamingMonitor.style.display = 'block';
    streamLogContainer.innerHTML = `<div class="stream-log-entry" style="color:var(--error-color)">[ERROR] calculation failed: ${escapeHtml(err.message)}</div>`;
  } finally {
    if (activeSandboxRun===attempt) {
      activeSandboxRun=null;
      if (metricMode===mode) {
        sbRunBtn.disabled=false;
        sbRunBtn.textContent='Run Sandbox Route';
      }
    }
  }
}

// --------------------------------------------------------------------------
// PROMPT SUBMISSION & ORCHESTRATION (CHAT MODE)
// --------------------------------------------------------------------------
async function sendMessage() {
  if (conversationBusy || activeImageReader) return;
  const draftText = promptInput.value;
  const prompt = draftText;
  if (!prompt.trim()) return;
  if (/(^|\s)#private\b/i.test(prompt) && !privateConversation) {
    const image = pendingImageData;
    setConversationPrivacy(true);
    pendingImageData = image;
    if (image) showImageDraftPreview();
    promptInput.value = draftText;
  }
  if(pendingImageData!==null&&pendingImageData!==undefined&&pendingImageData!=='') {
    try {imageInputContract().parseImageDataUrl(pendingImageData);}
    catch(error){imageInputRefusal(error);return;}
    if(privateConversation){contextNotice('Private image analysis is unavailable in the local text runtime. Your draft and attachment are kept; nothing was sent.');return;}
  }
  if(conversationContextBlocked){blockConversationContext();return;}
  const executionMode=executionModeSelect?.value==='cloud'?'cloud':'balanced';
  const localOnlyChoice=executionModeSelect?.value==='local';
  const outboundPermissions=localOnlyChoice?{web:false,cloud:false}
    :allowWebSearch?.type==='checkbox'&&!allowWebSearch.checked?{web:false,cloud:true}:null;
  if(executionMode==='cloud'&&(privateConversation||window.getProjectMemorySelection?.()?.selection)) {
    renderExecutionModeControl();
    contextNotice('Direct cloud cannot use private conversations or selected project notes. Choose the local-only scope or clear it explicitly. Your draft and attachment are kept.');return;
  }
  if(!historyFits([...conversationHistory,{role:'user',content:prompt}])){
    contextNotice(conversationHistory.length>=MAX_HISTORY_RECORDS
      ? 'This conversation has reached its message limit. Start a new conversation; your draft and attachment are kept.'
      : 'This request exceeds the conversation context limit. Shorten your draft or start a new conversation; your draft and attachment are kept.');
    return;
  }
  contextNotice();
  conversationBusy = true;
  sendButton.disabled = true;

  const welcomeScreen = document.querySelector('.assistant-welcome');
  if (welcomeScreen) {
    welcomeScreen.remove();
  }

  cancelImageRead();
  sentImageData = pendingImageData; // capture at module level before clearing
  const planningHistory=getHistoryForPayload();
  const selectedMemory=privateConversation?null:window.getProjectMemorySelection?.();
  const memory=selectedMemory?.selection?JSON.parse(JSON.stringify(selectedMemory)):null;
  const turn = { prompt, draftText, textDraftRevision, imageDraftRevision, history: planningHistory, active: true, executionStarted: false, finalized: false, committed: false,
    controller:new AbortController(),privateMode:privateConversation,privacyToken,imageData:sentImageData,memory,interaction:null,cancelSent:false,executionMode,outboundPermissions,searchOutcomeScope };
  turn.sourceToken=!turn.privateMode&&!turn.memory?window.chloqSearchSources?.beginTurn():null;
  activeConversationRun = turn;renderStopControl();announceAnswer('Working on your request.');
  appendMessage('user', prompt, pendingImageData);
  const thinkingId = appendThinkingBubble();turn.thinkingId=thinkingId;

  try {
    const payload = {
      prompt,
      privateMode: turn.privateMode,
      privacyToken: turn.privacyToken || undefined,
      mockMode: false,
      conversationHistory: planningHistory,
      hasImage: !!turn.imageData,
      ...(turn.executionMode==='cloud'?{executionMode:'cloud'}:{}),
      ...(turn.outboundPermissions?{outboundPermissions:turn.outboundPermissions}:{}),
      ...(turn.memory?{projectMemory:turn.memory.selection}:{}),
      minFreeRamPercent: ramReserveExplicit && ramReserveSlider ? parseInt(ramReserveSlider.value, 10) : undefined
    };

    const response = await fetch('/api/orchestrate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),signal:turn.controller.signal,redirect:'error'
    });

    const plan = await response.json();
    if(plan.metadata?.interaction)turn.interaction=plan.metadata.interaction;
    if(turn.privateMode&&plan.metadata?.private_mode===true&&typeof plan.metadata.privacy_token==='string'
      &&/^[a-f0-9]{64}$/.test(plan.metadata.privacy_token))turn.privacyToken=plan.metadata.privacy_token;
    if(!isActiveConversationRun(turn)){cancelConversationInteraction(turn);return;}
    if(!response.ok)throw new Error(turn.memory?memoryRefusalMessage(plan.error)
      :plan.error==='CONVERSATION_HISTORY_LIMIT'?'The conversation exceeds its context limit. Your draft is retained; shorten the context or start a new conversation'
      :plan.error==='EXECUTION_MODE_SCOPE_CONFLICT'?'Direct cloud cannot use private conversations or selected project notes. Your draft is kept'
      :plan.error==='EXECUTION_MODE_SIMULATION_UNSUPPORTED'?'Direct cloud requires a live request, not a simulation. Your draft is kept'
      :plan.error==='EXECUTION_MODE_INVALID'?'Choose a supported execution preference. Your draft is kept'
      :plan.error==='OUTBOUND_CLOUD_DENIED'?'This request requires cloud execution, which is disabled. Your draft is kept'
      :plan.error==='OUTBOUND_WEB_DENIED'?'This request requires web search, which is disabled. Your draft is kept'
      :plan.error==='APPROVAL_TABLE_INVALID'?'Check the table for duplicate IDs, invalid status or amounts, and missing rows. Your draft is kept'
      :plan.error==='REQUIRED_SEARCH_NOT_PLANNED'?'The plan skipped required web search. Your draft is kept'
      :'Orchestration failed');
    if(plan.metadata?.simulation_only===true)throw new Error('The server returned a routing simulation. Your draft is kept');
    if(turn.outboundPermissions&&(!plan.metadata?.outbound_permissions
      ||['web','cloud'].some(kind=>turn.outboundPermissions[kind]===false&&plan.metadata.outbound_permissions[kind]!==false))) {
      cancelConversationInteraction(turn);throw new Error('Server did not confirm your outbound permissions. Your draft and attachment are kept');
    }
    if(turn.executionMode==='cloud'&&(plan.metadata?.execution_mode!=='cloud'||plan.metadata?.private_mode===true
      ||plan.decomposition?.tasks?.length!==1||plan.decomposition.tasks[0].id!==1
      ||plan.decomposition.tasks[0].description!==turn.prompt||plan.decomposition.tasks[0].hub!=='cloud'
      ||plan.decomposition.tasks[0].hub_hint!=='cloud'||plan.decomposition.tasks[0].selected_model)) {
      cancelConversationInteraction(turn);
      throw new Error('Server did not confirm the intact direct-cloud policy. Your draft and attachment are kept');
    }
    if(turn.memory&&(!memoryDescriptorMatches(plan.metadata?.project_memory,turn.memory)
      ||!plan.decomposition?.tasks?.length||plan.decomposition.tasks.some(task=>task.hub!=='local'||task.needs_web!==false||task.selected_model?.startsWith('local:'))))
      throw new Error(memoryRefusalMessage('MEMORY_REFERENCE_UNCONFIRMED'));
    turn.memoryMetadata=turn.memory?plan.metadata.project_memory:null;

    if (privateConversation) {
      if (!plan.metadata?.private_mode || !turn.privacyToken) throw new Error('Server did not confirm private execution. Refusing to continue.');
      privacyToken=turn.privacyToken;
    }
    // Consume only the accepted send's inputs. Planning refusal leaves the
    // complete draft in place; edits made while planning belong to the next send.
    if(textDraftRevision===turn.textDraftRevision&&promptInput.value===turn.draftText) {
      promptInput.value='';promptInput.style.height='auto';
    }
    if(imageDraftRevision===turn.imageDraftRevision&&!activeImageReader&&pendingImageData===turn.imageData) {
      pendingImageData=null;imageUploadInput.value='';
      document.querySelector('.image-preview-strip')?.remove();
    }
    removeThinkingBubble(thinkingId);

    // Update Side Panel Dashboard UI
    renderDistributionUI(plan);

    // Run actual/mock task execution pipeline
    await runExecutionSimulation(plan, turn);

  } catch (err) {
    if(!isActiveConversationRun(turn))return;
    announceAnswer('Request could not complete. Review the message in conversation history.');
    console.error('Error during orchestration:', err);
    removeThinkingBubble(thinkingId);
    appendMessage('assistant', privateConversation
      ? 'Private request could not proceed. No cloud fallback was attempted; start a new private conversation if the session expired.'
      : `I encountered an error while routing the task: ${err.message}. No execution was completed.`);
  } finally {
    if(turn.sourceToken)window.chloqSearchSources?.endTurn(turn.sourceToken);
    if(turn.memory)cancelConversationInteraction(turn);
    turn.imageData=null;turn.active=false;
    if(activeConversationRun===turn){sentImageData=null;activeConversationRun=null;conversationBusy=false;sendButton.disabled=Boolean(activeImageReader);renderStopControl();
      if(privateModeToggle)privateModeToggle.disabled=false;}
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
    // Treat model and web-derived HTML as text. Markdown formatting is allowed,
    // but raw HTML must never become executable DOM.
    processed = escapeHtml(processed);
    marked.setOptions({
      breaks: true,
      gfm: true,
      headerIds: false,
      mangle: false
    });
    processed = marked.parse(processed);
  } else {
    // Fallback: basic formatting
    processed = escapeHtml(processed)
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
          trust: false
        });
      }
    } catch (e) {
      // If KaTeX fails, show raw LaTeX in a code block
    }
    return block.type === 'display'
      ? `<pre class="math-fallback">$$${escapeHtml(block.content)}$$</pre>`
      : `<code>$${escapeHtml(block.content)}$</code>`;
  });

  return processed;
}

function appendMessage(sender, text, imageDataUrl, { renderedLayout = false,memoryMetadata=null } = {}) {
  const msgContainer = document.createElement('div');
  msgContainer.className = `chat-message ${sender}`;
  setTimeout(() => msgContainer.classList.add('visible'), 50);
  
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
    // Only the explicit local compiler call can supply a rendered layout.
    // Marker words in untrusted model/error text must not enable raw HTML.
    if (renderedLayout === true) {
      bubble.innerHTML = text;
    } else {
      bubble.innerHTML = renderMarkdown(text);
    }
  }

  if(sender==='assistant'&&memoryMetadata) {
    const provenance=document.createElement('details');provenance.className='memory-provenance';
    const summary=document.createElement('summary');summary.textContent='Project reference supplied · local only';
    const details=document.createElement('p');details.textContent=`Project: ${memoryMetadata.projectId}\nRevision: ${memoryMetadata.revision}\nNotes: ${memoryMetadata.noteIds.join(', ')}\nSources: ${memoryMetadata.sourceIds.join(', ')}\nReference supplied; answer not independently verified.`;
    provenance.appendChild(summary);provenance.appendChild(details);bubble.appendChild(provenance);
  }
  msgContainer.appendChild(avatar);
  msgContainer.appendChild(bubble);
  chatLog.appendChild(msgContainer);
  chatLog.scrollTop = chatLog.scrollHeight;
  return bubble;
}

function appendThinkingBubble() {
  const id = 'thinking-' + Date.now();
  const msgContainer = document.createElement('div');
  msgContainer.className = `chat-message assistant`;
  msgContainer.id = id;
  setTimeout(() => msgContainer.classList.add('visible'), 50);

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
    if (plan.metadata?.private_mode) compDetails.textContent = 'Private policy: local executor only. This is not a capacity estimate; execution rechecks actual hardware.';
    else if(plan.metadata?.fallback_reason) compDetails.textContent = `Intact-request fallback: ${plan.metadata.fallback_reason}. Semantic verification remains unverified.`;
    else compDetails.textContent = `Hardware headroom: ${plan.hardware_capacity?.score ?? 'unavailable'}/1000 (uncalibrated heuristic). Compute pressure: ${c1}%; memory pressure: ${c2}%; task complexity: ${Number.isFinite(c3)?c3+'%':'unknown'} (separate, estimated).`;
  }

  if (plan.ratio.local !== plan.ratio.after_headroom) {
    headroomReserveContainer.style.display = 'block';
    headroomPctText.textContent = `${Math.round(plan.ratio.after_headroom * 100)}% local routing score`;
  } else {
    headroomReserveContainer.style.display = 'none';
  }

  tasksEmptyState.style.display = 'none';
  taskList.innerHTML = '';
  taskList.style.display = 'flex';

  plan.decomposition.tasks.forEach((task, index) => {
    const li = document.createElement('li');
    li.className = 'task-item';
    li.style.setProperty('--i', index);
    li.id = `task-item-${task.id}`;
    const hubClass = task.hub === 'local' ? 'local' : 'cloud';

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
        <span class="task-title"><strong>Task ${escapeHtml(task.id)}:</strong> ${escapeHtml(displayDesc)}${webBadge}</span>
        <span class="task-tag ${hubClass}">${escapeHtml(task.hub)}</span>
      </div>
      <div class="task-complexity-row">
        <span>Estimated difficulty: <strong>${Number.isFinite(task.original_complexity)?escapeHtml(task.original_complexity)+'/100':'unknown'}</strong></span>
        <span>Uncalibrated</span>
      </div>
      <div class="task-complexity-row" style="border-top:none; padding-top:0; font-size:10px; color:var(--text-muted)">
        <span>Type: ${escapeHtml(task.reasoning_type || 'general')}</span>
        ${task.routing_note ? `<span>${escapeHtml(task.routing_note)}</span>` : ''}
        ${task.depends_on?.length ? '<span>Dependency handoff</span>' : ''}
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
      <div class="group-badge">${escapeHtml(g.group)}</div>
      <div class="group-details">
        <div class="group-title">Tasks: ${escapeHtml(g.tasks.join(', '))}</div>
        <div class="group-sub">${escapeHtml(g.sequence)}</div>
      </div>
      <span class="group-hub-icon ${g.hub === 'local' ? 'local' : 'cloud'}">${escapeHtml(g.hub.toUpperCase())}</span>
    `;
    groupsList.appendChild(div);
  });

  streamingMonitor.style.display = 'none';
  streamLogContainer.innerHTML = '';
}

// --------------------------------------------------------------------------
// LIVE STREAMING & REAL TASK EXECUTION
// --------------------------------------------------------------------------
async function runExecutionSimulation(plan, turn) {
  if (turn && (!isActiveConversationRun(turn) || turn.executionStarted)) return;
  if (turn) turn.executionStarted = true;
  streamingMonitor.style.display = 'block';
  writeStreamLog('Initializing execution flow pipeline...');
  await sleep(200);

  const tasks = plan.decomposition.tasks;
  const groups = plan.execution_plan.groups;
  const privateRun = plan.metadata?.private_mode === true || (turn?turn.privateMode:privateConversation);
  const runPrivacyToken = plan.metadata?.privacy_token || (turn?turn.privacyToken:privacyToken);
  const runInteraction = plan.metadata?.interaction;
  const apiKey = privateRun || turn?.memory || selectedKeyProvider() !== 'gemini' || geminiKeyInput.value.trim().startsWith('nvapi-') ? undefined : geminiKeyInput.value.trim();

  const taskOutputs = {};
  const taskStatuses = {};
  const modelUsed = {};
  const verificationLabels = {};
  const searchOutcomes = {};
  const outcomeScope = turn ? turn.searchOutcomeScope : searchOutcomeScope;

  async function executeTask(task) {
    if (turn && !isActiveConversationRun(turn)) return;
    if ((task.depends_on || []).some(id => taskStatuses[id] !== 'completed')) {
      taskStatuses[task.id] = 'blocked';
      taskOutputs[task.id] = '[BLOCKED] A required task did not complete.';
      writeStreamLog(`[BLOCKED] Task ${task.id}: dependency failed.`);
      return;
    }

    let partialInput = "";
    if (task.depends_on && task.depends_on.length > 0) {
      partialInput = task.depends_on.map(depId => taskOutputs[depId] || "").join("\n\n");
    }

    if (task.depends_on?.length) writeStreamLog(`[HANDOFF] Using completed output from Task ${task.depends_on.join(', ')}.`);

    const webTag = task.needs_web ? ' 🌐' : '';
    writeStreamLog(`[${task.hub.toUpperCase()}${webTag}] Executing Task ${task.id}...`);

    try {
      const response = await fetch('/api/execute-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(turn?{signal:turn.controller.signal}:{}),redirect:'error',
        body: JSON.stringify({
          taskId: task.id,
          interaction: runInteraction,
          privateMode: privateRun,
          privacyToken: privateRun ? runPrivacyToken : undefined,
          description: task.description,
          hub: task.hub,
          apiKey: apiKey,
          partialInput: partialInput,
          imageData: task.id===1?(turn?turn.imageData:sentImageData)||undefined:undefined,
          // Private tasks and selected tools already receive the whole current
          // request as description. Send genuine prior history explicitly;
          // normal decomposed model workers keep the original pending request.
          conversationHistory: turn
            ? (privateRun || task.selected_model === 'local:structured-tool'
                ? turn.history.map(record => ({ ...record }))
                : historyForPendingTurn(turn))
            : getHistoryForPayload(),
          needs_web: task.needs_web,
          reasoning_type: task.reasoning_type ?? 'unknown',
          hub_hint: task.hub_hint,
          complexity: Number.isFinite(task.original_complexity)?task.original_complexity:null,
          selected_model: task.selected_model || undefined,
          minFreeRamPercent: ramReserveExplicit && ramReserveSlider ? parseInt(ramReserveSlider.value, 10) : undefined,
          allow9B: task.allow9B === true
        })
      });

      const result = await response.json();
      if (turn && !isActiveConversationRun(turn)) return;
      // Acquisition is a separate observation, including on failed workers.
      // Accept only the fixed public contract, never model/error prose.
      const search = result?.web_search;
      if (outcomeScope === searchOutcomeScope && !privateRun && !turn?.memory && result?.taskId === task.id
        && Number.isSafeInteger(task.id) && task.id > 0
        && result.private_mode !== true && result.privateMode !== true && !result.project_memory
        && search && typeof search === 'object' && !Array.isArray(search)
        && Object.keys(search).length === 1 && Object.hasOwn(search,'status')
        && ['available','no_supported_evidence','acquisition_unavailable'].includes(search.status)) {
        searchOutcomes[task.id] = search.status;
      }
      if (!response.ok) throw new Error(turn?.memory?memoryRefusalMessage(result.error):result.error || `HTTP ${response.status}`);
      if(turn?.memory&&!memoryDescriptorMatches(result.project_memory,turn.memory,turn.memoryMetadata))
        throw new Error(memoryRefusalMessage('MEMORY_REFERENCE_UNCONFIRMED'));
      if(turn&&!privateRun&&!turn.memory) {
        if(turn.sourceToken)window.chloqSearchSources?.accept(turn.sourceToken,task.id,result);
        else if(result.web_augmented||result.source_inspection)turn.sourceInspectionMissing=true;
      }
      if (result.execution_status !== 'completed' || typeof result.output !== 'string' || !result.output.trim()) {
        throw new Error(result.output || 'Task did not complete');
      }
      taskStatuses[task.id] = 'completed';

      taskOutputs[task.id] = result.output || '';
      modelUsed[task.id] = result.model_used || task.hub;
      verificationLabels[task.id] = taskVerificationLabel(result);

      const webNote = result.web_augmented ? ' (web-augmented)' : '';
      const modelNote = result.model_used ? ` [${result.model_used}]` : '';
      writeStreamLog(`[${task.hub.toUpperCase()}] Task ${task.id} finished${modelNote}${webNote}`);
      const preview = (result.output || '').substring(0, 120).replace(/\n/g, " ");
      writeStreamLog(`[OUTPUT] ${preview}...`);

    } catch (err) {
      if(turn&&!isActiveConversationRun(turn))return;
      writeStreamLog(`[ERROR] Task ${task.id} execution failed: ${err.message}`);
      taskStatuses[task.id] = 'failed';
      taskOutputs[task.id] = `[FAILED] Task ${task.id}: ${err.message}`;
    }
  }

  const byId = new Map(tasks.map(task => [task.id, task]));
  const groupById = new Map(groups.flatMap(group => group.tasks.map(id => [id, group])));
  const groupRemaining = new Map(groups.map(group => [group, group.tasks.length]));
  const ordered = [...groupById.keys()].map(id => byId.get(id)).filter(Boolean);
  // Dependency depth prioritizes work that unlocks further tasks.
  const depth = new Map();
  for (const task of [...ordered].reverse()) {
    for (const id of task.depends_on ?? []) {
      depth.set(id, Math.max(depth.get(id) ?? 0, (depth.get(task.id) ?? 0) + 1));
    }
  }
  const pending = new Set(ordered.sort((a, b) => (depth.get(b.id) ?? 0) - (depth.get(a.id) ?? 0)));
  const cloudLimit = Math.max(0, ...groups.map(group => group.tasks.filter(id => byId.get(id)?.hub === 'cloud').length));
  const active = { local: 0, cloud: 0 };
  const limits = { local: 1, cloud: cloudLimit };
  const running = new Set();

  function updateRoutingActivity(hub) {
    const node = document.getElementById('routing-center-node');
    const particles = document.getElementById('particles-' + hub);
    const method = active[hub] ? 'add' : 'remove';
    node?.classList[method]('pulse-' + hub);
    particles?.classList[method]('active');
  }

  while (pending.size || running.size) {
    if (turn && !isActiveConversationRun(turn)) return;
    for (const task of pending) {
      if (!(active[task.hub] < limits[task.hub]) ||
          (task.depends_on ?? []).some(id => !Object.hasOwn(taskStatuses, id))) continue;
      pending.delete(task);
      active[task.hub]++;
      updateRoutingActivity(task.hub);
      const group = groupById.get(task.id);
      const groupElement = document.getElementById('group-item-' + group.group);
      const taskElement = document.getElementById('task-item-' + task.id);
      if (groupElement) groupElement.style.borderColor = 'var(--accent-color)';
      if (taskElement) taskElement.style.borderColor = 'var(--accent-color)';
      const work = executeTask(task).finally(() => {
        active[task.hub]--;
        running.delete(work);
        if (turn && !isActiveConversationRun(turn)) return;
        updateRoutingActivity(task.hub);
        if (taskElement) {
          const color = taskStatuses[task.id] === 'completed' ? 'var(--success-color)' : 'var(--error-color)';
          taskElement.style.borderColor = color;
          const badge = taskElement.querySelector('.task-tag');
          if (badge) badge.style.color = badge.style.borderColor = color;
        }
        const remaining = groupRemaining.get(group) - 1;
        groupRemaining.set(group, remaining);
        if (remaining === 0) {
          const complete = group.tasks.every(id => taskStatuses[id] === 'completed');
          if (groupElement) {
            groupElement.style.borderColor = 'var(--border-color)';
            const badge = groupElement.querySelector('.group-badge');
            if (badge) badge.style.backgroundColor = complete ? 'var(--success-color)' : 'var(--error-color)';
          }
          writeStreamLog('[SYSTEM] Execution Group ' + group.group + (complete ? ': completed.' : ': incomplete.'));
        }
      });
      running.add(work);
    }
    if (!running.size) break;
    await Promise.race(running);
  }

  if(turn&&!isActiveConversationRun(turn))return;
  writeStreamLog('\n[SYSTEM] Orchestration final outputs generated.');
  await sleep(150);

  if (turn && !isActiveConversationRun(turn)) return;
  const selection = selectFinalAnswer(plan, taskOutputs, taskStatuses);
  const responseBubbleHTML = compileResponseHTML(plan, taskOutputs, modelUsed, taskStatuses, verificationLabels, selection,
    outcomeScope === searchOutcomeScope ? searchOutcomes : {});
  const answerBubble=appendMessage('assistant', responseBubbleHTML, undefined, { renderedLayout: true,memoryMetadata:turn?.memoryMetadata??null });
  if(turn?.sourceToken)window.chloqSearchSources?.mount(turn.sourceToken,answerBubble);
  if(turn?.sourceInspectionMissing&&answerBubble) {
    const notice=document.createElement('p');notice.textContent='Retrieved source inspection unavailable. Reload the app to retry; the answer is not independently verified.';answerBubble.appendChild(notice);
  }
  // No await between successful publication and atomic user/canonical answer admission.
  if (turn) {
    commitConversationTurn(turn, selection);
    turn.finalized = true;
    announceAnswer(selection.incomplete?'Response incomplete. Review conversation history.':'Response ready in conversation history.');
  }
  if(!turn||activeConversationRun===turn)sentImageData=null; // Only the owning execution clears shared attachment state.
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
function detectSubtaskDiscrepancies() {
  // Different quantities sharing a unit do not establish a contradiction.
  // Semantic claim comparison needs evidence before we report a resolution.
  return [];
}

// Compile final chat response listing all task outputs
function taskVerificationLabel(result) {
  const verification = result?.verification;
  if (result?.execution_status === 'completed' && result.execution_kind === 'deterministic_tool'
    && result.llm_inference === false && verification?.status === 'supported'
    && verification.factualTruthCertified === false && Array.isArray(verification.supported)
    && verification.supported.length > 0 && Array.isArray(verification.unresolved)
    && verification.unresolved.length === 0) {
    return 'Calculation checked against supplied inputs; factual assumptions remain unverified.';
  }
  return 'Answer not independently verified.';
}

const INCOMPLETE_RESPONSE_NOTICE = 'Incomplete response: one or more tasks failed, were blocked, or have no confirmed output. Successful results are shown below; check task details for failures.';
const NO_COMPOSITION_NOTICE = 'Incomplete response: no final task combined the completed work. Individual results are shown below.';

function selectFinalAnswer(plan, taskOutputs, taskStatuses = {}) {
  const tasks = plan.decomposition.tasks;
  const completed = tasks.filter(task => taskStatuses[task.id] === 'completed'
    && typeof taskOutputs[task.id] === 'string' && taskOutputs[task.id].trim()
    && !/^\[(FAILED|BLOCKED|MOCK|FALLBACK|OFFLINE)/.test(taskOutputs[task.id]));
  const taskIncomplete = completed.length !== tasks.length;

  // A task ID does not establish synthesis. Collapse only an explicit compiler
  // whose valid dependency closure covers every completed task. This is a
  // structural check, not proof that the model preserved every requested fact.
  const byId = new Map(tasks.map(task => [task.id, task]));
  const coversAll = task => {
    if (byId.size !== tasks.length) return false;
    const seen = new Set(), active = new Set();
    let valid = true;
    const visit = id => {
      if (active.has(id) || !byId.has(id)) { valid = false; return; }
      if (seen.has(id)) return;
      seen.add(id); active.add(id);
      const dependencies = byId.get(id).depends_on ?? [];
      if (!Array.isArray(dependencies)) valid = false;
      else for (const dependency of dependencies) visit(dependency);
      active.delete(id);
    };
    visit(task.id);
    return valid && seen.size === tasks.length;
  };
  const modelPlan = plan.metadata?.decomposition_source === 'local_model';
  const compiler = !taskIncomplete && completed.find(task => task.reasoning_type === 'formatting' && coversAll(task)
    && (!modelPlan || task.id === plan.metadata.final_answer_task_id));
  const compositionMissing = modelPlan && tasks.length > 1 && !taskIncomplete && !compiler;
  const selected = compiler ? [compiler] : completed;
  const text = selected.length === 1 ? taskOutputs[selected[0].id]
    : selected.map(task => `### ${task.description}\n${taskOutputs[task.id]}`).join('\n\n---\n\n')
      || 'No completed task output is available.';
  return { text, selectedTaskIds: selected.map(task => task.id), incomplete: taskIncomplete || compositionMissing,
    notice: compositionMissing ? NO_COMPOSITION_NOTICE : INCOMPLETE_RESPONSE_NOTICE };
}

function compileResponseHTML(plan, taskOutputs, modelUsed = {}, taskStatuses = {}, verificationLabels = {}, selection = selectFinalAnswer(plan, taskOutputs, taskStatuses), searchOutcomes = {}) {
  const localCount = plan.decomposition.tasks.filter(t => t.hub === 'local').length;
  const cloudCount = plan.decomposition.tasks.filter(t => t.hub === 'cloud').length;
  const webCount = plan.decomposition.tasks.filter(t => t.needs_web).length;
  const discrepancies = detectSubtaskDiscrepancies(plan, taskOutputs);
  const { text: finalOutputRaw, incomplete } = selection;
  const finalOutputFormatted = (incomplete
    ? `<p style="color:var(--error-color)">${selection.notice}</p>` : '') + renderMarkdown(finalOutputRaw);
  const searchNotices = plan.decomposition.tasks.map(task => {
    if (!Number.isSafeInteger(task.id) || task.id < 1) return '';
    const status = searchOutcomes[task.id];
    const text = status === 'acquisition_unavailable'
      ? 'Web retrieval failed. Current facts could not be verified. Try again later.'
      : status === 'no_supported_evidence'
        ? 'No usable web evidence was retrieved. Current facts could not be verified.' : '';
    return text ? `<p class="search-outcome-notice">Task ${task.id}: ${text}</p>` : '';
  }).join('');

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
      <p class="verification-notice" style="font-size:12px;color:var(--text-muted)">Execution completion is not a correctness verdict. Check each task's verification below.</p>
      ${finalOutputFormatted}
      ${searchNotices}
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
            <li>Local tasks: <strong>${localCount}</strong> (Heavy: <strong>${escapeHtml(plan.models?.localModelSize || '9B')}</strong>, Coder: <strong>${escapeHtml(plan.models?.mediumModelSize || '7B')}</strong>, Web/Light: <strong>${escapeHtml(plan.models?.lightModelSize || '3B')}</strong>)</li>
            <li>Cloud tasks: <strong>${cloudCount}</strong> (Model: <strong>${escapeHtml(plan.models?.cloudModelName || 'gemini-2.5-flash')}</strong>)</li>
            <li>Local routing score after caps: <strong>${Math.round(plan.ratio.after_headroom * 100)}%</strong> (not a RAM reservation)</li>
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
            <span><strong>Task ${escapeHtml(task.id)}:</strong> ${escapeHtml(displayDesc.substring(0, 120))}${displayDesc.length > 120 ? '...' : ''}${webBadge}</span>
            <span style="text-transform: uppercase; font-weight: 700; color: ${accentColor}; font-size: 9px;">${escapeHtml(task.hub)} · ${escapeHtml(model)}</span>
          </div>
          ${discrepancyNote}
          <div class="task-verification" style="font-size:11px;color:var(--text-muted)">${escapeHtml(verificationLabels[task.id] || 'Answer not independently verified.')}</div>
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
