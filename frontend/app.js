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
function renderExecutionModeControl() {
  const selected=Boolean(window.getProjectMemorySelection?.()?.selection);
  const localOnly=privateConversation||selected;
  if(executionModeSelect){executionModeSelect.disabled=localOnly;if(localOnly)executionModeSelect.value='balanced';}
  if(allowWebSearch){
    allowWebSearch.disabled=localOnly||executionModeSelect?.value==='local';
    if(allowWebSearch.disabled)allowWebSearch.checked=false;
  }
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
  if(executionModeSelect)executionModeSelect.value='balanced';
  renderExecutionModeControl();
  if(!privateConversation&&privacyStatus)privacyStatus.textContent=window.getProjectMemorySelection?.()?.selection
    ?'Project reference: local only. No cloud fallback or external search.'
    :'Normal mode: cloud fallback and web search may send content externally.';
};

function setConversationPrivacy(enabled) {
  resetConversation();
  privateConversation=enabled;privacyToken=null;
  if(executionModeSelect)executionModeSelect.value='balanced';
  if(privateModeToggle)privateModeToggle.checked=enabled;
  if(privacyStatus)privacyStatus.textContent=enabled
    ?'Private: no cloud fallback, no external search, no saved chat. Local failure refuses safely.'
    :'Normal mode: cloud fallback and web search may send content externally.';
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
  if(error?.credentialServer&&error.message==='PREVIEW_STORAGE_DISABLED')return 'This software preview cannot save provider keys. Nothing was saved.';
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
  tempBar.style.width = `${…25343 tokens truncated… supported. The former Ollama task-only
reservation/always-release path is removed because it lacked equivalent thermal,
resident-memory, serialization, context and owned-cleanup contracts. Its bounded
transport remains an isolated compatibility test surface; it is not an admitted
application executor. Native runtime owns all local admission/reservations and
quarantine; the dispatcher never reserves or releases native capacity.
Direct native diagnostic callers in scripts remain separate from application
worker policy and must follow their frozen protocols. Trusted runtime/transport
exports are not a sandbox against malicious local code.
[backend/modelAvailability.js](backend/modelAvailability.js) explains availability
without reserving. Its cold requirement includes the shared 64 MiB owner-guard
allowance in addition to the valid resident estimate plus 1200 MiB; unknown estimates
remain unavailable. Resident reuse retains task working memory plus 900 MiB, and
current ledger reservations are charged once in either advisory requirement.
This does not grant execution or clear runtime holds.
[backend/localRuntime.js](backend/localRuntime.js) rechecks
readiness, hardware, runtime profile and context, switches only an owned model,
and runs every local call through [backend/localScheduler.js](backend/localScheduler.js).
[backend/capacityLedger.js](backend/capacityLedger.js) is the sole in-process RAM
reservation authority. This is not a multi-process atomic ledger.

[scripts/start_model_server.sh](scripts/start_model_server.sh) launches the native
server, disables prompt logging/core dumps and checks ownership/launch holds.
[scripts/runtime_owner_guard.mjs](scripts/runtime_owner_guard.mjs),
[backend/runtimeOwnerGuard.js](backend/runtimeOwnerGuard.js) and
[backend/processIdentity.js](backend/processIdentity.js) bind cleanup to PID/start/
boot identity; kernel parent-death handling and scoped tests cover owned children.
Unknown child identity does not authorize signaling. Stop attempts start a
suspend-inclusive four-second cleanup watchdog before observation; unconfirmed
exit fails supervision. The dedicated guard CLI then exits so kernel parent-death
handling stops its directly owned child rather than leaving a live handle hung.
[scripts/lib/trial_runtime_gate.mjs](scripts/lib/trial_runtime_gate.mjs) quarantines
the known crashed binary and restricts the diagnostic replacement. A negative
hold is not positive qualification of every other executable. The diagnostic-only
bundle path belongs to the separate, unshipped trial entrypoint; the shared
shipping gate retains the pinned binary and bundle checks without a home path.

Cold model admission currently requires resident estimate +1200 MiB and the
local runtime adds a conservative 64 MiB owner-guard allowance. Resident reuse
requires task working memory +900 MiB physical headroom. Missing temperatures
and readings at/above the hard 85°C ceiling block inference; lower limits are
allowed. Swap/zram is not additional physical admission capacity. Inference
checks hardware periodically; ordinary execution is not an OS cgroup sandbox.
Owned model idle cleanup is two minutes, not unloading every request.
Cancellation cleanup reviewed 2026-10-11: a client abort is not native exit.
Routing/queue review 2026-11-22: specialist eligibility can demote a local model
route, but cannot override a hardware-ratio rejection. Cancelled waiting work is
removed immediately from the bounded FIFO; cancelled active work keeps its slot
until cleanup settles. Each entry retains the submitting caller's async privacy,
memory and outbound-policy scope across queue handoffs.
Dispatched work with unconfirmed termination/cleanup retains its ledger reservation
and quarantines further local generation, including already queued work. Unknown
finish metadata rejects. Explicit recovery uses the original verified runtime
identity, not replacement ownership files; confirmed exit/reuse releases only its
held reservation. Unowned uncertain work cannot be auto-cleared or killed.
Original-identity cleanup now uses the platform adapter described below. This
is not a guarantee of arbitrary process-family cleanup or hostile-account isolation.

### Budgets, context and transport

[backend/contextProbe.js](backend/contextProbe.js) checks runtime template/token/
context capacity rather than silently accepting overflow.
[backend/boundedResponse.js](backend/boundedResponse.js) bounds response bytes.
[backend/requestCancellation.js](backend/requestCancellation.js) and
[backend/elapsedBudget.js](backend/elapsedBudget.js) bound whole execution requests
to at most 180 seconds and include Linux suspend time; invalid clocks fail closed.
[backend/executionBudget.js](backend/executionBudget.js) and
[backend/measuredBudget.js](backend/measuredBudget.js) separate measured speed
estimates from capability labels. [backend/kvMemoryEstimate.js](backend/kvMemoryEstimate.js)
estimates KV geometry, not complete measured memory. Runtime completion and
performance metadata are separate in
[backend/runtimeCompletion.js](backend/runtimeCompletion.js),
[backend/runtimeTimings.js](backend/runtimeTimings.js),
[backend/runtimeProfile.js](backend/runtimeProfile.js) and
[backend/reasoningStudy.js](backend/reasoningStudy.js).
Reasoning-channel parsing reviewed 2026-10-10: the study accepts one exact leading
closed thinking block or separately supplied reasoning metadata. Orphan, nested,
repeated, truncated or noncanonical delimiters return an empty final answer and
`invalid_reasoning_boundary`; execution stays incomplete and verification unverified.
The invocation entry point additionally bounds queue/startup/transport/body in
one suspend-inclusive invocation budget, preserves the original HTTP budget
checkpoint separately from composed signals, and rechecks before native dispatch.
Shared interactions reviewed 2026-10-29: [backend/interactionBudget.js](backend/interactionBudget.js)
retains the original orchestration elapsedBudget across dependent task HTTP
requests. The browser carries metadata.interaction={handle,scope}; both opaque
bearer values are required, and private interactions additionally bind the exact
valid privacy token. This is not browser authentication or a user-wide quota.
No client deadline/remaining-time field can extend it. Linux suspend and clock
failure retain the existing fail-closed semantics; restart discards all handles.

TTL equals the original configured request budget, at most180000ms. Registry
limits are64 records,32 issued integer task IDs,8 attached requests per interaction
and128 globally; live/terminal records are not evicted before original expiry.
Each actual planned task ID admits one attempt atomically: pending/completed/failed
duplicates return409, distinct IDs may contain identical task text. No result cache
or same-ID retry is offered. Invalid supplied metadata never becomes standalone;
execute-task without interaction remains a fresh separately bounded request.
This cannot detect semantic retries that intentionally omit the authority.

Planning/validation, search, queueing, tools, provider/fallback and final worker
stages share the original remaining time. Dispatch checks follow synchronous
payload/identity preparation too. Explicit cancel or an admitted request disconnect
cancels siblings/future waves; normal response finish only detaches. Metadata
attachment release never releases native capacity. HTTP cancellation does not
establish native quiescence or authorize releasing retained reservations. Cleanup
may outlive the interaction deadline; remote provider quiescence is unconfirmed.
See [the bounded experiment report](docs/evidence/PHASE1_SHARED_INTERACTION_BUDGET_2026_10_29.md).
Selected legacy synthesis/history paths use bounded character truncation; this
is a remaining fidelity limitation, not proof of intact unlimited context.

### Cloud, evidence and private execution

[backend/geminiProvider.js](backend/geminiProvider.js),
[backend/nvidiaProvider.js](backend/nvidiaProvider.js) and
[backend/cloudCompletion.js](backend/cloudCompletion.js) handle bounded external
provider calls. Gemini supplies the current vision path; NVIDIA/local adapters
do not establish vision capability. [backend/ollamaProvider.js](backend/ollamaProvider.js)
is compatibility support; llama.cpp is the active registry provider.
[backend/webSearch.js](backend/webSearch.js) retrieves from fixed public search
endpoints with bounds and redirect rejection; it is not arbitrary URL browsing.
[backend/evidencePrompt.js](backend/evidencePrompt.js) labels evidence as untrusted.
Search association reviewed2026-11-08: the dependency-free scanner accepts
balanced, nonnested known result-div containers with exactly one title anchor
and one supported snippet field. It handles quoted attributes, ASCII class
separators and ordinary nested markup; raw/RCDATA/inert spans cannot create
fields or leak attribute text. Ambiguous/unsupported or over-budget markup
falls back to the existing structured instant-answer API. This deliberately
limited grammar can reduce HTML coverage; it is not browser tree recovery or
verified live-search compatibility. Returned text is parser-normalized search
snippets/instant answers, not fetched or verified source pages.
Both cloud evidence and nonempty local search context admit the complete filtered
evidence packet at at most12000 serialized UTF8 bytes. Overflow returns fixed413
`SEARCH_EVIDENCE_TOO_LARGE` before final generation or credential access; no row
or JSON suffix is silently cut. This is the evidence-packet bound, not the total
prompt or native-token limit. Empty evidence retains the existing truthful local
abstention and cloud refusal. Formatter retrieval times are not publication or
quote timestamps. Optional retrieval metadata and the source view are described below.
No prompt wrapper guarantees complete injection resistance or factual truth.

For ordinary live Balanced text, a clear foreground command to search the
web requires web permission and an explicit retrieval task. A recognized
search command with permission denied refuses before native planning. A split
that omits retrieval refuses before any worker and keeps the draft. Intact
fallback retains the retrieval requirement even if worker consent narrows. The binding
uses narrow command syntax. The wider word matching heuristic still only
suggests search. Source relevance, implicit current questions and follow-up
requests require further evidence.

Sandbox slider values stay in the simulated routing preview. Live HTTP planning
uses host measurements even when the caller supplies metrics. A mock plan or
explicit simulated complexity produces a display-only result with no execution
receipt or live interaction slot. Chat refuses a preview response before
clearing its draft. The native runtime still performs its own resource checks.

Search outcomes reviewed2026-11-14: opt-in retrieval metadata distinguishes
parsed rows, no supported rows and acquisition failure; legacy array callers
retain their shape. A completed bounded parse without rows can include unsupported
markup or narrow instant-answer coverage, so it never establishes that the web
has no results. Normal worker `web_search.status` is derived after whole-evidence
admission: `available`, `no_supported_evidence` or `acquisition_unavailable`.
The existing no-evidence cloud500 also carries only the fixed outcome and task ID;
other errors, cancellation and evidence overflow retain their existing behavior.
Fixed task-labelled failure/no-evidence notices appear beside the final answer,
including incomplete turns, separately from model output, source packets and
canonical history. Private/selected-memory work and mismatched/unknown metadata
cannot supply notices. No provider, retry, parser coverage or proxy policy changes.

Source inspection reviewed2026-11-08: normal common200 worker responses may include
`source_inspection`, an available packet or fixed unavailable limit variant.
The metadata adapter preserves legacy array callers; it records the actual
DuckDuckGo HTML/API branch and one ISO retrieval time for all applicable local,
cloud and fallback evidence formatters. The immutable packet preserves admitted
ordered title/URL/snippet rows, originating integer task ID and fresh UUID; it is
not an execution handle or durable source identity. It can accompany an
unavailable worker, without changing completion/history/verification status.
Private and selected-memory paths do not attach packets; early utility responses
and HTTP errors are outside this optional common-response contract.

[frontend/searchSources.js](frontend/searchSources.js) validates exact packet/row
schemas, task identity, method/time, private markers and current/captured scope
before retaining any data. At most5 whole rows, title512/URL2048/snippet4096 UTF8
bytes, evidence JSON12000 and packet14000 bytes; inspection-only field overflow
suppresses inspection without changing fitting generation. Pending and mounted
packets share65536 serialized UTF8 bytes per conversation. Overflow refuses whole
with a visible limitation; clear/reset releases the charge, with no prefix/eviction.
This is a serialized-data budget, not a browser heap measurement or secure erase.

The source disclosure uses inert textContent independently of answer Markdown,
showing originating task, acquisition, retrieval time and exact parsed snippet.
It neither fetches URLs nor claims that a final solver read/verified/cited every
row. Inspector generation tokens prevent stale pending publication; completed
views survive ordinary turns until explicit clear/new conversation/private/
selected-memory/project changes. Project transitions revoke even when selection
was already null. Details collapse is presentation only; explicit clear removes
source text/metadata and cannot reload it. Pending reservations are released on
failed/aborted rendering. The inspector does not copy source packets into conversationHistory, browser
storage, automatic notes or a second source store. Model answers may independently
quote their input evidence. Manual note fields and the explicit unapproved-draft bridge below support
user-reviewed retention. Missing
module preserves ordinary chat with a fixed inspection limitation when sources
were returned. Synthetic browser/HTTP tests do not prove useful recall or facts.


[backend/privacyBoundary.js](backend/privacyBoundary.js) and
[backend/privateExecution.js](backend/privateExecution.js) enforce the separate
local-only path, token propagation, outbound allowlist and refusal without safe
local capacity. Model decomposition, cloud/search and Laya are skipped. Narrow
flag-enabled deterministic tools may execute locally; they are not LLM reasoning.
Private orchestration rechecks cancellation after awaiting hardware metrics.
Native runtime derives private endpoint/owned/logging requirements from active
async-local privacy scope even when its caller omits the optional flag. The
Ollama compatibility transport independently rejects private-scope calls.
The private fetch guard validates and forwards the same normalized URL/Request,
not a shadowable display property; Request method/body/headers/signal survive.
[backend/runtimePrivacy.js](backend/runtimePrivacy.js) checks native logging flags.
[backend/keyStore.js](backend/keyStore.js) manages encrypted external credentials;
private execution branches before credentials/provider fallback.

Credential reads reviewed2026-11-05: only an initially absent `keys.enc` is fresh
empty state. Existing nonregular/unreadable/malformed envelopes and invalid
provider maps refuse before reset or legacy migration. Version/hex/schema checks
and strict UTF8 decoding precede migration; valid own provider string arrays,
including unknown provider buckets, survive version1-to-version2 migration.
No automatic corrupt backup, empty replacement or raw parse-error log is made.
Read/schema refusal is a fixed503 `CHLOQ_KEYSTORE_UNREADABLE`; authentication and
missing/invalid-master errors retain separate fixed messages/codes. List/save/
remove surface errors in the browser; failed removal retains the displayed list.
This does not provide whole-path sandboxing, concurrent-writer isolation, atomic
master/envelope pair publication or fsync durability. A valid migration can have
published before a later cleanup error; refusal is not a rollback guarantee.

Gemini failover reviewed2026-11-08: both primary cloud and local-to-cloud
worker fallback use the same lazily resolved ordered/deduplicated pool: request
key, stored Gemini keys, Gemini environment key, Google environment key. Local
success never resolves it. The fallback validates natural final text inside each
attempt;429/transport/HTTP errors and empty/capped/filtered output can advance to
the next configured key. Only an explicit successful completion sets actual
cloud executor/model; exhausted Gemini attempts precede the existing NVIDIA
text-only fallback. Every attempt retains the same admitted history, dependency
and evidence envelope plus original cancellation/deadline. Fixed failure logs
omit keys and raw provider errors. Credential-store503 remains outside provider
failure catches, and private/project-memory local-only paths never acquire this
fallback authority. No persistent key-health, retry taxonomy or provider reorder
is introduced; this is control-flow parity, not measured provider availability.

A failed local worker with cloud fallback disallowed returns an unavailable
task and identifies that fallback is disabled. With fallback permitted and no
provider configured, the unavailable task identifies the missing configuration.

Project preservation reviewed2026-11-05: the explicit operator CLI
[scripts/preserve_project_memory.mjs](scripts/preserve_project_memory.mjs) uses
[backend/projectMemoryExport.js](backend/projectMemoryExport.js) and the store's
`captureProjectExport` path. It validates the complete committed catalog with
production schemas/quotas, while allowing only the presence of an unread private
regular bounded `.recall-owner` for this inert read. Ordinary record, snapshot
and mutation paths keep their foreign-owner refusal. Stage/mutation evidence
still refuses; no lock is removed, copied or interpreted as a dead process.
Root descriptor plus complete name/file bigint nanosecond signatures are checked
around capture. Drift refuses; there is no filesystem transaction guarantee.
The frozen export includes only the requested project and informational
schema/epoch/high-water, with original IDs/source/local-only assertions and a
retention notice. Other project records/tombstones and execution handles are absent.

Only after capture does the writer exclusively create a new0700 directory and
0600 partial file, sync/publish/read back exact bounded bytes, check final
inode/mode/content/inventory and sync the destination/parent. `preserved-project.json`
is an inert wrapper, rejected as an active memory store. Any uncertain output
failure refuses without cleanup; partial copies may remain. No import, activation,
snapshot transfer, source mutation or restored-restart claim follows. Later
source changes make this copy historical; source deletion cannot erase it.
This retains the uncompromised owning-account assumption, not an openat sandbox.

The export destination also excludes configured/default memory roots and every
ancestor containing recognized `store.json`/recall/mutation/stage evidence, by
lstat presence only. It never opens another store's marker/metadata to decide.
This prevents nesting output inside a different valid memory store, where the
new subdirectory would otherwise break its strict catalog. Stat errors refuse;
unknown project-only orphan directories and an unregistered empty directory
concurrently becoming a store cannot be globally classified. Choose a dedicated
output outside working stores; this is not cross-process destination discovery.

## Tools and typed graph

`CHLOQ_ARCHITECTURE_V2=1` enables the bounded tools slice;
`CHLOQ_PHYSICS_TOOLS=1` additionally enables the physics family. Defaults are off.
[backend/structuredToolPlanner.js](backend/structuredToolPlanner.js),
[backend/exactTools.js](backend/exactTools.js) and
[backend/localUtilities.js](backend/localUtilities.js) cover narrow parsing,
bounded arithmetic/powers and greetings, not arbitrary agentic code execution.
[backend/toolRegistry.js](backend/toolRegistry.js) registers constant-power roots,
exact decimal power sums, explicit arithmetic, linear-unit conversion and
classical kinetic energy. [backend/exactArithmetic.js](backend/exactArithmetic.js)
parses standalone `Calculate` requests with a bounded numeric grammar. It uses
exact rational arithmetic and returns a terminating decimal or a reduced
fraction for a repeating result. Division by zero yields an unavailable tool
result. Compound requests and word problems use ordinary routing.
The opt-in [approved-amount tool](backend/approvedAmountSum.js) sums signed
integers for rows with explicit APPROVED status in a complete typed table.
It does not infer approval from prose.
Unsupported units, shapes, families or bindings reject; no generated code runs.

[backend/taskGraph.js](backend/taskGraph.js) validates version1 graphs up to32
tasks, string IDs, provenance, executor allowlists, dependencies and declared
outputs. [backend/graphExecutor.js](backend/graphExecutor.js) runs the synchronous
tools-only graph with ledger reservations and dependency/unit checks.
[backend/frozenEvidence.js](backend/frozenEvidence.js) verifies bounded frozen
evidence envelopes; it does not make this endpoint fetch live sources.
[backend/verifiedAssembly.js](backend/verifiedAssembly.js) preserves supported and
unresolved leaves, execution states, assumptions and evidence independently.
`supported` means a bounded computation/evidence check under supplied assumptions;
`factualTruthCertified` remains false. A completed model answer remains unverified.

## HTTP and frontend contracts

The private Windows preview is explicit and disposable: loopback is required,
outbound access and storage saves are disabled, and optional WMI output remains
unavailable rather than invented. No Windows inference is qualified.

Image attachment and Send use labeled native buttons, including keyboard
activation, without an icon asset dependency. The Image button opens the
existing file input without submitting the draft.

The first approved local-only note selection preserves unsent text, not images
or previous conversation context. Switching or clearing existing notes,
changing privacy, and nested resets do not carry that draft into a new scope.

If model status cannot be observed during a filesystem change, `GET /api/models`
returns a retryable `503 MODEL_STATUS_UNAVAILABLE` without exposing the failed
path or stopping the application. A retry reads fresh status. Successful model
inventory responses expose advisory readiness, not absolute asset paths or local
runtime configuration.

Explicit project records reviewed2026-11-02: the four project-scoped POST commands in
[docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md) use the pure
[backend/projectMemoryPrivacy.js](backend/projectMemoryPrivacy.js) guard before
[backend/projectMemoryCommands.js](backend/projectMemoryCommands.js) lazily obtains
[backend/projectMemoryStore.js](backend/projectMemoryStore.js). The bounded,
versioned normal-mode store is separate from volatile chat and credentials.
Source excerpts/local-only policy/revisions persist across clean restart; no
model recall or automatic chat attachment is implied. Private commands refuse
before memory I/O. Interrupted locks/staging refuse pending reviewed recovery.
The explicit panel uses [frontend/projectMemory.js](frontend/projectMemory.js)
for request/generation state and
[frontend/projectMemoryPanel.js](frontend/projectMemoryPanel.js) for inert DOM
rendering and the real conversation privacy hook. Startup/expand/mode changes
never retrieve notes automatically. Closing/private transitions clear drafts and
abort/invalidate pending requests. Project switching now refuses dirty/edit/source
drafts or pending operations; an accepted pristine switch closes the old view.
Only explicit Forget deletes disk
content. Sources/hash assertions remain inspectable and unverified.

Explicit project discovery reviewed2026-11-14 adds normal-only POST
`/api/project-memory/catalog` with exactly `enabled:true` and optional existing
privacy fields. The same pure privacy/sticky-token guard precedes the lazy store.
The ordinary validated catalog runs in the existing same-root queue and returns
only complete sorted canonical IDs, at most16 and1024 serialized UTF8 response
bytes. It internally validates full local records; it is not a names-only disk
read. Corrupt/unsafe/busy storage refuses whole, while a missing root is empty
without writes. No new index, recall lease or mutation authority is created.

Show saved projects is explicit and separate from choosing, Open and selecting
local chat notes. Its independent transient controller bounds fetch and complete
body to15seconds/1024 raw bytes and rejects late/superseded/private/closed results.
No automatic discovery, note opening, first-row choice or browser persistence is
added. Manual input and chooser share draft-safe switching; same-ID is a no-op,
refusals preserve fields/approval/selection, and accepted changes revoke old source
context and pending catalog publication before closing the prior notes. Names
can be sensitive; the panel discloses local validation and releases them on clear,
close or private entry. Synchronous directory validation is not preemptible by the
HTTP deadline and is not an OS resource-bound or cross-process snapshot claim.

Normal local-only execution foundations reviewed2026-11-02 live in
[backend/projectMemoryContext.js](backend/projectMemoryContext.js). An internal
opaque context capability uses separate async-local policy, revocation/current
checks, a1KiBUTF8 reference cap, copied final-user-message formatting and exact
native endpoint/fetch validation. Gemini/NVIDIA(including nativeHTTPS)/legacy
Ollama and search/query adapters independently veto this scope before outbound
construction. Private mode remains separate and refuses these capabilities.
Reviewed2026-11-03: HTTP orchestration now accepts an explicit strict
`projectMemory:{enabled:true,projectId,revision,noteIds}` selector; private,
simulated/image, raw-note/policy overrides and standalone references refuse.
The gateway injects the same complete reference into planner, validator, worker
and synthesis input before the native template/token probe, tagging/freezing
prepared turns so a raw transport cannot silently omit memory. Currentness is
rechecked at queued/native dispatch and publication; owned/log-disabled native
runtime is mandatory. Only canonical `http://127.0.0.1:8080` is admitted.
The panel now exposes explicit whole-note selection at the current approved
revision. Commands return exact content-free base/per-note serialized byte counts
from the same backend projection/formatter; the browser adds only array commas and refuses
overflow without truncation. The server/native probe remains definitive.
A separate metadata-only selection survives panel collapse while note bodies and
drafts clear. Its visible local-only badge persists outside the disclosure.
Changing/removing selection, changing project/privacy or mutating the selected
project cancels current work and clears volatile history/drafts/answers before
another policy can use them. Each send captures its own selection/privacy/image,
AbortController and original authority; stale replies/catch/finally cannot affect
a newer turn. Plan/worker descriptors must match project/revision/note/source IDs,
local-only policy and the same per-turn snapshot before successful publication.
Cloud key access is omitted for selected turns; completed memory interactions
are cancelled to release snapshots while the selector persists for fresh turns.
Source/revision provenance uses inert DOM outside canonical answer history.
Trusted low-level JavaScript is privileged, not an untrusted tool-execution surface.

[backend/projectMemorySnapshots.js](backend/projectMemorySnapshots.js) now owns
the internal immutable execution-projection cache: at most64snapshots,4KiB each/256KiB total and1KiB
printed reference, with original interaction status/signal and no new expiry.
Execution notes retain exact text, note/source IDs and differing copied excerpts;
identical excerpts are represented once. Archival labels/references/hashes remain
in durable records/UI. No summarization or inference-policy change is introduced.
The interaction registry retains only a frozen reference bound once before plan
publication; claims cannot omit it to downgrade execution. Selection/mutation
races, uncertain publications and cancellation revoke cache bodies/capabilities.
The store's optional synchronous publication observer and owned `.recall-owner`
lease exclude other store instances while snapshots exist. Release jobs serialize
and have one reserved queue slot; unknown ownership/cleanup refuses rather than
reaps. The server now shares one lazy store/observer/cache with the commands;
a mutation cancels bound work before acknowledgement. Worker claims retain the
reference even when clients omit an echo. Memory-bound graph/tool shortcuts,
web/query construction, cloud credentials/providers and cloud fallback refuse;
failed planning cannot publish a cloud-permitted plan. API responses expose only
note/source IDs, revision and policy/byte metadata, never the cached reference.
Unpublished failure releases its snapshot; shutdown attempts memory and native
cleanup independently, retaining the existing uncertain-native stay-alive hold.
All three execution routes decode collected UTF8 once and refuse invalid bytes.
Browser reload never restores selection or auto-loads records; see [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md).

All supported HTTP traffic enters the loopback server. Defaults: app3000, native
runtime8080; override the app port for an owned test server rather than taking
another process's port. [backend/localAccess.js](backend/localAccess.js) enforces
Host/Origin/fetch-site checks but not authentication against local processes.

| Route | Meaning |
| --- | --- |
| `GET /api/metrics` | Measured hardware/source metadata, not guaranteed capacity |
| `GET /api/models` | Registry, admission, reservations and advisory device/model capabilities |
| `POST /api/orchestrate` | Plan only, privacy policy and dependency grouping |
| `POST /api/execute-task` | Execute one task; optional shared interaction and issued taskId; inspect executor, execution and verdict |
| `POST /api/cancel-interaction` | Validate pair/privacy, cancel siblings/future waves; native quiescence remains unconfirmed |
| `POST /api/execute-graph` | Flag-gated tools-only typed graph; disabled returns404 |
| `POST /api/keys/add`, `POST /api/keys/remove`, `GET /api/keys/list` | Credential mutation and masked inventory; not experiment endpoints |

Ordinary bodies are capped at1 MiB; execute-task bodies at15 MiB. Images, prompts
and history have further schema limits. Responses are complete, not native token
streams. [frontend/streamingHandler.js](frontend/streamingHandler.js) is historical
scaffolding, not evidence of production streaming. Frontend dependency failures
block synthesis rather than inventing successful upstream data. Main-answer assembly
uses a completed formatting task only when its valid transitive dependency closure
covers all tasks and all outputs are confirmed completed. Otherwise it retains every
completed output in plan order, including formatting results. Missing/empty/unknown
states remain incomplete; task IDs alone do not establish synthesis. This structural
coverage rule does not certify semantic completeness or correctness of a synthesis.

Final-answer admission reviewed2026-10-30 (CHLOQ-OVERNIGHT-REVIEW-20261031):
[backend/modelCapabilities.js](backend/modelCapabilities.js) and
[frontend/modelCapabilities.js](frontend/modelCapabilities.js) separate listed cold-fit
estimates from installed tiers that pass the advisory snapshot. They use available
physical RAM after reservations and the existing cold admission thresholds. Native
process support and a present runtime executable are prerequisites for snapshot
readiness. The check does not start or qualify a model, reserve capacity, verify
weights, or infer GPU capacity or model skills. Unknown fit and unmeasured skills
remain visible.

For the ordinary offline text path, the light worker is reminded to apply the
latest applicable correction, check all requirements and follow the output
format. This instruction leaves history, routing, model identity, saved-note
permissions, deadlines and reply validation unchanged. It is guidance for the
worker rather than an independent correctness check.

[frontend/app.js](frontend/app.js) selects one canonical raw main-answer source
under the existing completion/plan-order/compiler-closure rules. Both rendering
and memory consume that selection; nonselected drafts receive no memory allocation.
The user stays pending during execution. After successful terminal rendering,
the current user and canonical assistant are admitted together as exact strings
under a20record/16384UTF8content-byte cap. Neither is admitted if the whole pair
cannot fit or there is no selected completed output. Empty/whitespace-only records
are not admitted; single characters and literal markup are preserved as data. Partial output retains the same plain
incomplete warning in memory; verification notices/layout HTML are not answer text.
Unsuccessful orchestration/rendering no longer leaves an orphan user in history.
Planning-draft recovery reviewed2026-11-04: text and image stay in the composer
until planning accepts the send. Refused/failed planning retains the complete
draft; accepted planning consumes only the unchanged text/image revision it
captured. New edits and privacy-reset lifetimes cannot be overwritten by an old
response. Browser history fidelity reviewed2026-11-05 is described below.
An active per-send identity and once-only flags reject duplicate/stale frontend
publication; they do not add cancel/regenerate UI or a second deadline authority.

Browser history fidelity reviewed2026-11-05: exact received strings, Unicode and
literal markup are retained; display escaping remains separate. There is no
prefix clipping, trim marker or silent oldest-pair eviction. Before planning,
the current-inclusive history must fit20records/16384UTF8content bytes; refusal
keeps the editable draft/image and sends nothing. A completed pair that cannot
fit is omitted atomically and permanently blocks later sends in that conversation,
with a visible notice, until explicit reset. The displayed answer remains visible.
The New conversation control cancels owned work and preserves only the unsent
same-mode draft/completed image; privacy/project transitions still clear data.
An overlarge pending draft can be shortened and retried without resetting.
This admission is not native token-fit verification. Final-worker history clipping
and duplicate cloud-history formatting are repaired below; helper-context limits remain.
Regression coverage: [tests/exact-browser-history.test.mjs](tests/exact-browser-history.test.mjs).
Active final-answer tests use a new versioned exact-history corpus; the original
[final-memory protocol](docs/evidence/final_answer_memory_2026_10_31/PROTOCOL.md)
and frozen fixture remain historical evidence without retroactive edits.

Structured-tool handoff reviewed2026-11-02: a selected `local:structured-tool`
worker receives a copy of the send's genuine prior history; its description already
contains the complete current request. This avoids treating a staged first user as
a prior conversation constraint. The backend still refuses any genuine nonempty
history for that context-blind tool. No matching-text deduplication, generic model
history change or server bypass is introduced. Regression coverage is in
[tests/context-fidelity-frontend.test.mjs](tests/context-fidelity-frontend.test.mjs).

## Observability and configuration

Setup diagnostics reviewed2026-11-02:
[backend/readinessReport.js](backend/readinessReport.js) and
[scripts/doctor.mjs](scripts/doctor.mjs) produce an observational, redacted report
without runtime launch, endpoint/provider contact, credentials, configuration
writes or capacity acquisition. The selected tier's regular-file/GGUF-header
observations remain `present_unverified`; model hashes and quality are not
verified. Executable identity uses the existing bounded32MiB reader and negative
launch holds; absence of a hold is not positive qualification. Cold estimates
include1200MiB plus64MiB owner allowance and give swap zero credit, but actual
runtime reservations/context/ownership/hardware checks still decide execution.
The default local scope never declares inference ready from observations alone.
`--profile app` has the narrower Linux/Node/configuration-prerequisites scope.
Asset locations reviewed2026-11-03 use the pure
[backend/modelAssets.js](backend/modelAssets.js) resolver. Present nonempty absolute
`CHLOQ_MODEL_DIR` replaces exactly the manifest's models/ prefix;
`CHLOQ_LLAMA_BIN` overrides the manifest executable. A null manifest executable
uses an exact per-user home path (`.local/bin/llama` or `.local/bin/llama.exe`);
this is not a native platform support decision. Explicit library runtimePath
is an observational adapter override only. No implicit PATH/tilde discovery,
filesystem probe, download or qualification occurs in this resolver. It returns
frozen copies of all registered primary/companion paths and exact SHA256 pairing.
Invalid traversal/control/alias/hash-map/duplicate-file configuration and lexical
source/data/credential overlaps refuse before side effects. Lexical containment
is not canonical filesystem identity; doctor's no-follow leaf observation and
runtime realpath/hash holds remain separate.

The checked, data-only tab-delimited [scripts/resolve_assets.mjs](scripts/resolve_assets.mjs)
bridge supplies one snapshot to each shell operation; no eval or hidden failing
process substitution. [scripts/download_models.sh](scripts/download_models.sh)
validates profile/configuration before mkdir/curl, uses those manifest destinations
and verifies all hashes before .part rename. [scripts/verify_models.mjs](scripts/verify_models.mjs),
registry/status, doctor, launcher, owner CLI and native cleanup consume the same
asset mapping. Both split shards are required before launch. Owned process
matching uses NUL-separated argv, serve as argv1 and one exact registered PRIMARY;
companions/siblings/prefixes, duplicate or overriding -m/--model= aliases refuse.
PID/start/boot/executable checks and the existing sole owner/ledger/holds remain.
Operational logs/PID/lock locations still belong to this checkout; generation
updates/rollback and their state separation remain a packaging gate.

Software-preview packaging reviewed2026-11-03:
[scripts/lib/local_release.mjs](scripts/lib/local_release.mjs) reads a single Git
HEAD commit and [scripts/local_release_files.json](scripts/local_release_files.json),
not live working-tree data. The91source-file allowlist is limited to current
backend/frontend/runtime helpers and the preview guide; historical variants,
credentials, notes, models, logs and tests are excluded. Symlink/submodule Git
entries, unsafe paths, oversized metadata/files and partial-clone configuration
refuse before output creation. A checked new private output root receives copied
bytes, generated private runtime package metadata and a fixed unqualified/blocked
release manifest. Deterministic tar metadata and gzip -n produce a reproducible
archive; hashes are integrity evidence, not publisher authentication.

[scripts/build_local_release.mjs](scripts/build_local_release.mjs) exposes the
builder. [scripts/verify_local_release.mjs](scripts/verify_local_release.mjs) checks
a fresh unpacked payload without writes: exact bounded manifest, regular
single-link files, stable identity/size/mode/timestamps, no symlink components or
unknown entries, byte hashes and an optional externally retained manifest pin.
Absent that pin, results explicitly mean internal consistency only. Directory
aliases at the output parent refuse before side effects. Limits include128regular
files and8MiB of file bytes including a separate64KiB-max manifest,1MiB per file.
This is no general hostile-filesystem/TOCTOU or safe-untrusted-tar extraction claim.

[scripts/start_local_preview.mjs](scripts/start_local_preview.mjs) runs the existing
app-only observational prerequisite check, announces unqualified inference, then
imports the same loopback server. It does not bundle/install/qualify native assets
or change ownership/admission. Clean-unpack smoke exercises actual HTTP/store,
external note restart, private refusal and a deterministic noLLM greeting with
native/outbound transports forbidden. See [docs/LOCAL_PREVIEW.md](docs/LOCAL_PREVIEW.md).
No installer, live updater, data migration or rollback is supplied. Operational
state separation and qualified-runtime/model/hardware acceptance remain release
gates; a built preview is never a qualified-beta verdict.

[backend/hardwareVector.js](backend/hardwareVector.js) and
[backend/memoryTelemetry.js](backend/memoryTelemetry.js) report measured/unavailable
values and bounded PSI/paging/zram metadata.
Telemetry is brand-independent: OS/architecture, logical and schedulable CPU
counts, aggregate busy/total CPU deltas, host vs effective RAM, and known swap
and working-volume amounts are surfaced separately from ratios. Units are MiB
and GiB. CPU-specific Linux driver provenance is required for admission; Windows
generic ACPI zone readings are diagnostic only and never populate CPU
temperature. Unavailable data are not zero; GPU/VRAM and unsupported CPU
sensors are not inferred, and the 8 GiB sandbox is explicitly simulated. During shutdown, already admitted metrics and
model inventory HTTP responses finish with Connection: close so their sockets
cannot become keep-alive work after the server stops listening.
Admission, capacity scoring, and the model-fit panel share the validity checks
for thermal and physical RAM observations: explicit unavailable provenance,
invalid temperature, an inconsistent total, or an explicitly unknown current
RAM value cannot be promoted by an old alias. Running sandbox requests lose
permission to render when switching scope; an old success cannot reopen the
live monitor.
[backend/cgroupMemory.js](backend/cgroupMemory.js) constrains Linux total and
available RAM by every visible finite cgroup-v2 ancestor limit and usage counter.
The effective available value is the smaller of host MemAvailable and visible
limit-minus-usage headroom, floored to MiB; no swap or cache-reclaim credit.
`host_ram_total_mb` and `host_ram_available_mb` retain separate physical observations.
Missing/invalid/moving constraint observations or unreadable Linux physical memory
make effective capacity unavailable. Standard unified hierarchy and private
namespace roots with readable memory.max are supported; hidden ancestors and
nonstandard mounts are not certified. Only an ENOENT at the true hierarchy root
may mean unlimited: mountinfo must prove one standard cgroup2 mount rooted at `/`,
without covering submounts, and statfs must confirm cgroup2. The memory controller
must be present; denied reads, missing descendant limits, changed mounts and
unproved root layouts remain unavailable. Mountinfo validation accepts at most
256 KiB; other observations at most16 KiB, with at most32 ancestor components.
Runtime warm/cold memory rechecks use the same conservative constraint reader.
Structured-tool hardware rejection returns HTTP503 with execution_status=unavailable,
no executor, no web augmentation and no successful result.
[backend/admission.js](backend/admission.js) enforces the thermal ceiling.
[backend/adaptiveReserve.js](backend/adaptiveReserve.js) samples non-model memory
bursts for the flagged tools slice with a900 MiB floor and conservative fallback;
it has not replaced the legacy20% routing reserve globally.
[backend/config.js](backend/config.js), [backend/config.json](backend/config.json)
and the model registry are active configuration. Legacy names/fallback display
values are not authorization to invent sensors or bypass physical admission.

[backend/outcomeLogger.js](backend/outcomeLogger.js),
[backend/boundedTraceStore.js](backend/boundedTraceStore.js),
[backend/traceRetention.js](backend/traceRetention.js) and
[backend/routingTrace.js](backend/routingTrace.js) provide bounded/sanitized normal
metrics and explanations; private requests bypass outcome persistence.
[backend/reasoningBenchmark.js](backend/reasoningBenchmark.js) is synthetic
evaluation support, not production quality certification.
`backend/_test.js` and `frontend/_test.js` are test helpers, not app entrypoints.

## Acceptance and limitations

See [docs/LAPTOP_CORE_ACCEPTANCE_PLAN.md](docs/LAPTOP_CORE_ACCEPTANCE_PLAN.md),
[docs/RUNTIME_RECOVERY_2026_10_08.md](docs/RUNTIME_RECOVERY_2026_10_08.md) and
[docs/MODEL_RD_ACCEPTANCE.md](docs/MODEL_RD_ACCEPTANCE.md) for dated evidence.
The historical ten-case diagnostic screen failed quality promotion; it is not a
fresh50-case holdout. Fast9B, high-end intrinsic reasoning, full planner fidelity,
representative sustained memory envelopes and complete recovery acceptance are
not established. Documents describe mechanisms, not a perfected/released product.

## Execution history admission — 2026-11-05

Task HTTP ingress now applies [backend/conversationContext.js](backend/conversationContext.js) before resolving privacy, claiming interaction task authority, loading credentials or dispatching work. The same 20-record / 16384 UTF-8 content-byte bounds used by planning apply; invalid history returns 400 `INVALID_CONVERSATION_HISTORY` and overflow returns 413 `CONVERSATION_HISTORY_LIMIT`. Omitted history remains an empty list. Rejected history does not consume a task claim.

[backend/privateExecution.js](backend/privateExecution.js) independently validates and copies history before asynchronous work for direct callers. Its model path forwards the complete ordered strings at both template probing and generation; the former 2000-character prefix clipping is removed. Native token overflow still refuses without shortening or cloud fallback. This is transport fidelity, not demonstrated recall.

Remaining limits: private standalone structured tools require empty genuine prior history and dependencies; private dependency clipping is repaired by whole-input admission below. The following final-worker update repairs normal history clipping, omission and duplicate-provider formatting. Whole-input dependency admission below replaces partial-input clipping. Tests: [tests/private-history-fidelity.test.mjs](tests/private-history-fidelity.test.mjs), using public synthetic data and transports only.

## Final worker role history — 2026-11-05

Normal local, Gemini and NVIDIA final workers now receive the exact admitted history once as ordered role messages, including synthesis and both provider-fallback directions. Local/NVIDIA use copied user/assistant records; Gemini maps assistant to model while preserving content. The final task/dependency/evidence prompt stays separate. The former 1500/3000-character suffix budgets, NVIDIA last-eight selection, flattened duplicate history and synthesis-history omission are removed. Image parts remain on the final Gemini user turn; text-only providers cannot accept image fallback.

For an issued sole text task, the authenticated pending user turn supplies the
plain task prompt when it exactly matches the issued description. Earlier
identical turns keep their positions. Image, project-memory, evidence and
dependency prompts retain their separate envelopes.

Native context probing still precedes local generation. Ordinary fallback may change provider under the existing policy after native refusal, but it must forward the same complete history; private/project-reference paths retain their local-only boundaries. Repeated historical messages and the existing current-inclusive worker snapshot are not heuristically deduplicated. Byte admission and synthetic provider success do not establish real API acceptance, reasoning quality or recall.

Remaining context work: search/extraction helper input scope, immutable context binding across task requests. Regression: [tests/normal-history-fidelity.test.mjs](tests/normal-history-fidelity.test.mjs) covers full history, compiler paths, exact byte/record edges, token refusal, images, actual provider sequences, web evidence and fallbacks using synthetic fetch/native-HTTPS transports. Existing deadline tests cover native HTTPS cancellation.

## Missing search evidence on fallback — 2026-11-05

When a web-required local task fails, the cloud fallback now always passes retrieval results through [backend/evidencePrompt.js](backend/evidencePrompt.js). Empty results, retrieval failure or unusable source URLs raise the fixed `SEARCH_EVIDENCE_UNAVAILABLE` code before Gemini/NVIDIA dispatch. The response is unavailable and explicitly states that cloud fallback was not attempted. The fallback-start event is emitted only after evidence validation. Initial cloud requests retain their existing missing-evidence refusal.

Direct local execution retains the existing prompt-level missing-evidence warning and unverified result policy; this fix does not prove that a real model follows that warning. Positive usable-evidence fallback remains supported. [tests/empty-evidence-fallback.test.mjs](tests/empty-evidence-fallback.test.mjs) exercises the absence/failure/invalid-source cases with synthetic transports; normal history tests retain the positive evidence controls.

## Whole dependency context — 2026-11-05

`validateDependencyContext` in [backend/conversationContext.js](backend/conversationContext.js) admits an entire dependency string up to16384 UTF-8 bytes, independently of the history cap. Omitted/null remains empty; nonstrings return400 `INVALID_DEPENDENCY_CONTEXT`, overflow413 `DEPENDENCY_CONTEXT_LIMIT`. HTTP checks run before task claim/dispatch; direct private calls also validate before awaits. Normal/private final prompts, synthesis, web final workers and fallbacks retain the complete admitted string, including whitespace, Unicode and tail constraints. Former1500/3500/6000/8000-character prefix clipping is removed. Native token fit still decides whether the complete assembled prompt can execute; no native context/hardware cap is raised. Inputs exceeding the byte bound are refused whole, never summarized implicitly. This is fidelity rather than model usefulness. Tests: [tests/dependency-context.test.mjs](tests/dependency-context.test.mjs), extended private/normal transport matrix with8500-character tail constraints and exact16384-byte dependency control.

## Intact local paired-inference adapter — 2026-11-05

[scripts/lib/paired_inference.mjs](scripts/lib/paired_inference.mjs) compares a fixed direct local worker with production `orchestrate` followed by an intact single local worker through `invokeModel`. It supports explicit public fixtures only; private markers/scope, selected-project-memory scope, web tasks and invalid/oversized history/dependencies refuse before admission. Multi-task, rewritten, tool, cloud, web, dependent or9B-opt-in plans are unsupported; this is not the full browser/decomposition benchmark. It preserves exact history/dependencies using the same final messages for both workers.

The default in-process admission callback refuses. A trusted qualified runner must supply active admission; saved JSON cannot serve as that callback. This is trusted local research code, not a sandbox against privileged callers. The adapter adds no launcher, credential access, network search or cloud fallback; planner helpers remain local and cloud plans are never dispatched. Native admission/ledger/owner cleanup remains authoritative in production gateway. A non-idle sole capacity ledger blocks/halts the pair without releasing reservations, including retained cleanup holds hidden by planner/validator fallback. This also conservatively rejects concurrent work as an invalid isolated comparison. Caller cancellation retains the cancelled outcome.

Each arm shares one suspend-aware deadline (maximum180seconds), including planning/validation; each final worker has a512-token cap and temperature0.5. Total planner+worker tokens/compute are not matched. Arm order is explicit/reversible, seed remains default/uncontrolled, and different model identities are reported rather than labelled same-model overhead. Outcomes distinguish blocked, unsupported, failed, cancelled, incomplete and completed-ungraded. Timing counters are runtime-reported; wall/inference/planning durations are host observations. No RAM peak, correctness score or adequacy result is invented. This preliminary adapter does not consume the historical four-arm memory manifest.

[scripts/paired_inference_preflight.mjs](scripts/paired_inference_preflight.mjs) is read-only and always reports blocked while runtime qualification and protocol freeze remain unresolved. It has no run/force flag; absence from the negative runtime hold is not qualification. Native operational qualification, source/model/template/sampler pins, repetitions/order balancing and independent answer grading remain required for a real study. Tests: [tests/paired-inference.test.mjs](tests/paired-inference.test.mjs) and [tests/paired-inference-integration.test.mjs](tests/paired-inference-integration.test.mjs).

Paired incomplete evidence reviewed2026-11-05: generations returned while their authority remains live retain allowlisted native finish/cap/verification metadata and valid runtime timing counters independently of completion. Unknown reasons remain unknown, negative/invalid counters become null, arbitrary provider fields are excluded and incomplete output text remains omitted. This resolves the earlier P3 diagnostic gap without grading partial output as successful.

## Private prior-context eligibility — 2026-11-05

Private browser task workers receive only genuine prior history; the whole current request is already their description. Normal decomposed workers still receive the current-inclusive history, and selected structured tools still receive genuine prior history. This is explicit envelope selection, never a heuristic removal of identical text. Private standalone tools require both empty history and empty dependency context. Any real prior record (including an identical repeated request) routes through the context-aware local model path or refuses when that model is unavailable; earlier constraints cannot be silently discarded for a deterministic result. Transport tests do not prove model semantic obedience. [tests/private-prior-context.test.mjs](tests/private-prior-context.test.mjs) covers first/followup browser sends, constrained/repeated prior records, no-history calculations and unavailable-model refusal.

## Interaction conversation commitments — 2026-11-05

[backend/interactionBudget.js](backend/interactionBudget.js) now binds the planning prior history and permitted worker envelope before publication. It retains only per-interaction random keys/keyed HMAC commitments plus mode metadata; raw prompt/history is not stored in the registry. Ordinary staged workers must echo exact prior H plus the original prompt P; private workers and selected structured tools must echo genuine prior H. Roles, order, whitespace, repeated records and Unicode are significant. A zero-prior ordinary interaction alone retains legacy empty/omitted-history compatibility or accepts exactly the staged original prompt, never a foreign record. Private/tool envelopes remain strict prior-only.

[backend/server.js](backend/server.js) binds context before planning publication and validates task/graph claims before consuming attempt authority. A history mismatch returns403 `INTERACTION_CONTEXT_MISMATCH`; a required staged envelope exceeding existing20-record/16384-byte bounds returns413 `INTERACTION_CONTEXT_LIMIT`. The graph API retains its generic error body with the refusal status. Correct retries remain available after mismatch. Existing standalone calls without interaction authority remain standalone. Existing registry users that do not bind context keep their metadata-only behavior; all HTTP planning interactions bind it.

Cancellation/expiry clears the commitment reference and overwrites its key buffer after synchronous abort callbacks; this is application-level cleanup, not guaranteed process-memory erasure. No key/commitment is returned, logged or persisted. Existing private/shared-budget/project-memory/native controls remain authoritative. This binds only history: private/tool and zero-prior legacy-empty envelopes do not pin the current description, and task descriptions/model choices/images/dependency outputs are not authenticated by this increment. No new persistent memory service or semantic correctness claim is introduced. Tests: [tests/interaction-context-binding.test.mjs](tests/interaction-context-binding.test.mjs), [tests/interaction-context-http.test.mjs](tests/interaction-context-http.test.mjs).

## Context-free shortcut eligibility — 2026-11-05

The authority lease now exposes only trusted `hasPriorConversation` (true/false, null when uncommitted/cleared). It is derived from committed planning history, never from a request's claimed boolean or string-equality guess. Explicit structured/greeting/power shortcuts and graph execution require a standalone interaction before claiming a task; genuine prior context refuses400 `INTERACTION_CONTEXT_UNSUPPORTED`, leaving a correct model retry available. Standalone calls without authority require empty validated received history. Unknown authority context is not proof of emptiness.

Graph ingress now validates history schema/UTF8 limits and retains its generic `GRAPH_REQUEST_REJECTED` error body. A graph with prior context cannot ignore it even when its history echo is valid. Greeting/exact-power shortcuts with prior context cannot complete or perform market search. An implicit greeting without an explicitly selected rule can proceed through the ordinary context-aware model path under its requested metadata/policy; it is not executed as a deterministic greeting. Zero-prior committed ordinary empty/staged envelopes remain eligible, and structured tools retain their explicit prior-only envelope. Private calculations keep the earlier strict genuine-prior rule.

This is conservative eligibility, not relevance interpretation or proof that a model obeys the prior constraint. It does not authenticate task descriptions/models/graphs/dependency outputs, or secure a remote service. Tests: [tests/shortcut-prior-context.test.mjs](tests/shortcut-prior-context.test.mjs), extended registry binding tests and existing private/memory/graph/shared-budget controls. All model outcomes in these regressions are synthetic.

## Issued structured-tool operation authority (2026-11-05)

This later increment narrows the earlier graph-provenance limitation. At trusted
planning publication, eligible normal `local:structured-tool` tasks and the
existing private exact-parser capability receive one transient per-task graph
commitment. Genuine prior records, selected memory, planned image/dependencies
or web requirements prevent issuance. Private issuance uses its existing single
leading `#private` control-marker rule; the original conversation commitment stays
intact and private plans are not promoted into ordinary decomposition.

The registry retains only keyed HMAC digests, with domain separation and its
per-interaction ephemeral key. Canonicalization admits at most16KiB,1024nodes and
depth16; object-key order is harmless, while arrays, purpose, tools, typed inputs,
origin/evidence/outputs/executors and unknown fields remain exact. Cancellation/
expiry clears graph commitments and the existing key. No raw private purpose or
graph is stored in that registry, returned as authority, logged or persisted.

Both bound execution routes enforce the issued operation before consuming a task
attempt. The graph endpoint compares the received graph; the task endpoint
regenerates the graph from the requested structured operation. An ID issued for
this family cannot switch to an unbound model/greeting/power family by changing
or omitting `selected_model`. Conversely a bound request cannot promote an
ordinary model/image task into this structured family. New dependency/image/web
context cannot be silently ignored. Mismatch403/invalid context400 leaves the
correct task/graph retry available. Graph errors retain their generic body.
The graph/task routes share one attempt, original clock, privacy and cancellation.
Memory-bound model graph use now refuses403 as unissued authority before the
earlier downstream unsupported-memory400; its correct model retry remains usable.

Standalone APIs retain their existing scope; graph calls still require empty
validated prior and no dependency/image/web context. At that structured-only
checkpoint ordinary worker fields were still unbound; the later issued-worker
contract below closes that projection gap. Image bytes, arbitrary dependency
outputs and result provenance remain unbound. This is operation correspondence
for one deterministic family, not remote authentication or factual correctness.
Tests: [tests/issued-graph-binding.test.mjs](tests/issued-graph-binding.test.mjs),
[tests/shared-budget-http.test.mjs](tests/shared-budget-http.test.mjs), existing
conversation/shortcut/private/graph/memory execution controls.

## Explicit historical project import (2026-11-06)

[backend/projectMemorySchema.js](backend/projectMemorySchema.js) now holds the
unchanged pure record, identity, quota and metadata predicates shared with the
normal store. `MemoryStoreError` remains re-exported by the store with the same
class identity. Its preservation-envelope validator checks supported exact
shapes/relationships, not authorship, factual truth or fresh approval. Wrapper
notice text is untrusted metadata and is never copied/echoed as an instruction.
[backend/projectMemoryPaths.js](backend/projectMemoryPaths.js) shares mandatory
private guards, filesystem-free leaf exclusions and lstat-only ancestor checks.
Extra protected roots strengthen fixed exclusions; they cannot disable them.
Exporter active source paths retain their existing contract, including supported
legacy characters; new artifact leaves keep their stricter character rules.

[scripts/import_project_memory.mjs](scripts/import_project_memory.mjs) calls
[backend/projectMemoryImport.js](backend/projectMemoryImport.js) only as an
explicit operator action. Fresh historical-copy approval and a wellformed
externally supplied SHA256 argument are mandatory before input I/O. Private
scope refuses first. After bounded private regular no-follow capture, the raw
digest must match that approval before destination creation. Strict UTF8/JSON
and production project validation also precede output. One
nonempty chosen project is supported. The file's `approved:true` is not consent;
valid authored data is not cryptographic producer authentication. The input's
original epoch/IDs, handles and wrapper notice never become new authority.

Existing saves allocate all new epoch/note/source/revision identities inside
an exclusive private container's `.unfinished-records`. Exact note/source data
and assertions are preserved. The actual captured allocator/project buffers must
match the approved prepared pair before creating final records; this closes a
confirmed cooperating-write race between semantic capture and buffer capture.
The final `records` directory is reserved with exclusive mkdir, never renamed
over an existing empty competing directory. A private owned `.stage` marker and
its directory are fsynced before any complete metadata/project file copies.
Exclusive copies are synced and checked for exact bytes/inode/mode/change
identity, then the directory is synced before owned-marker removal. General
helpers/catalog are never given an ignore-stage mode. Ordinary store validation
runs only after release. Any later failure is complete-but-uncertain, never a
reason to restore a marker, roll back or claim successful import.

After durable complete publication, an exclusive owned cleanup `.stage` hold in
staging excludes cooperating normal replacements. Exact inventory plus captured
bytes/size/ns/inode/mode/link identities precede deletion of only the two newly
generated staging files, owned hold and empty owned staging directory. Earlier
failures receive no cleanup. Cleanup/close failure refuses and can retain partial
staging beside complete final records. Success requires all closes. Original
store/export files are unchanged. No automatic root configuration, app start,
selection, source-lock recovery, model use or new inference authority occurs.
Import can deliberately reintroduce later-deleted/corrected historical facts;
its required approval/retention warning makes this choice explicit.

The protocol assumes cooperating normal writers and an uncompromised owning
account; it is not an adversarial openat sandbox or a cross-host transaction.
Tests: [tests/project-memory-import-schema.test.mjs](tests/project-memory-import-schema.test.mjs),
[tests/project-memory-import.test.mjs](tests/project-memory-import.test.mjs),
[tests/project-memory-import-cli.test.mjs](tests/project-memory-import-cli.test.mjs).


## Retrieved-source note drafts — 2026-11-08

The source inspector offers an explicit Prepare note draft action per retained
source. It stays disabled unless the existing project notes panel is explicitly
open/loaded, normal, idle and error-free, with no selected local-only reference
and a pristine fresh editor. An acknowledged missing project may have null
revision; preparing its draft does not create a store. Dirty/existing-note/repeated
capture refuses without replacing user work. No automatic open/list/save/select,
model invocation, URL fetch, new store/schema or runtime dependency is added.

The panel-owned bridge projects the complete title into an acquisition/time/title
label, with exact reference and excerpt, blank user note/hash and unchecked
approval. Detached native input/textarea roundtrips must preserve strings before
live fields change; CR/LF normalization refuses whole. All note/source/hash edits
revoke approval. Edits are retained user assertions, not original-page verification.
Only ordinary explicit approved Save uses the existing expectedRevision command.

[frontend/projectMemory.js](frontend/projectMemory.js) also exposes pure draft
projection and sizing helpers. Field limits remain note1024/excerpt1024/label128/
reference256 UTF8 bytes, independent of larger inspectable packets. The2048-byte
persisted-record UI estimate reserves maximum valid53-character revision,
55-character IDs and64-character checksum plus policy/schema keys. It is a
conservative upper bound and may refuse near-boundary records that shorter actual
IDs would fit; it is not an actual allocation or a save guarantee. Copy checks a
minimal one-character note plus whole source; prepared Save rechecks the curated
note. No source is silently shortened. Backend schemas/quotas and the independent
1024-byte chat-reference limit remain authoritative.

A prepared draft binds the retained source lease and current project/controller
generation/revision. Source clear/reset, selection/private/project/close/reload,
errors or revision drift revoke it; unrelated manual drafts survive source resets.
Own-save busy/ack revision transitions are distinguished from foreign changes.
Revocation during a pending save aborts/closes its controller and requires explicit
reopen/reload, disclosing that a sent save may already have committed. It does not
undo, automatically retry/rebase or claim a storage rollback. No derivative source
cache is added beyond the single editor draft.

The records controller captures payload and target before beforeMutation hooks,
rechecks generation/project/revision/scope after them, and rechecks active ownership
after render before transport. Final success is also withheld after terminal
render if target/generation/revision/scope changed or a replacement operation
started; an old acknowledgement cannot clear a newer draft. This does not undo an
already durable server write. Callbacks may synchronously close/change scope;
revoked commands cannot send a deferred request or overwrite newer state. Public
synthetic browser/backend/disk tests establish these mechanics, not model recall,
source truth, automatic consolidation or target-laptop performance.


## Issued worker task correspondence — 2026-11-08

Every HTTP-published task ID is partitioned into the existing semantic graph
commitment or a new keyed worker projection, including nongraph private,
project-memory and greeting/power tasks. The projection binds exact description,
initial hub, needs_web, reasoning_type, hub_hint, original complexity, selected
model and9B opt-in. It matches the existing browser transport; no client-provided
original descriptor/digest is trusted. The same per-interaction ephemeral key
uses a distinct HMAC domain plus task ID. Only32-byte digests are retained, up to32
per live record; no raw task description or public content fingerprint persists.

Omission/null aliases remain explicit: web unknown→null (distinct fromfalse),
reason unknown→unknown, hint/complexity/model→null; empty model aliases omission,
9B omission/null/false→false. Other boolean/numeric strings refuse. Descriptions
keep exact whitespace/Unicode/control markers with a1MiB rawUTF8 bound; JSON escape
expansion is allowed. Routing string fields are bounded to256UTF8 bytes; complexity
remains finite0–100/null. Publication validates a complete disjoint graph/descriptor
partition and prepares both maps before mutating issued state. Explicit empty
arrays represent all-graph mode, never an ID-only HTTP downgrade. Trusted low-level
registry callers can still omit the option for legacy ID-only behavior.

Claims compare received fields before consuming the task or attaching its
cancellation scope. Fixed400/403 refusal cannot spend a correct retry or renew
its original deadline; cancellation/expiry clears maps and overwrites the live key
buffer under the existing lifecycle. Graph semantic equivalence/private marker
rules remain unchanged. This binds the initial plan policy; eligible fallback may
still report another actual executor. Standalone calls retain the existing
single-user loopback scope. Images, dependency-output bytes/order/results, source
truth, semantic plan accuracy and factual model answers remain outside this
commitment. API keys and the mutable user RAM reserve are not committed and remain
subject to existing privacy/physical/thermal controls.

## Stop current request — 2026-11-08

The explicit Stop request control in [frontend/app.js](frontend/app.js) and
[frontend/index.html](frontend/index.html) is active only for an unfinished turn.
It revokes that turn before cleanup callbacks, removes its own thinking bubble,
ends only its source token, aborts the transmitted request signal and sends the
existing interaction cancellation with the captured private binding. A second
ownership check prevents reentrant cleanup or an old finally block from clearing
a replacement turn's busy state or attachment. Late planning still captures and
cancels its own returned authority before discarding the stale result. Final
group delays cannot publish a stopped answer or admit it to conversation history.

Stop preserves earlier complete conversation pairs, historical source cards and
their note-draft leases, and the exact current composer text/image/readers. It
does not restore an already-consumed input. Private mode and selected memory
remain selected; their existing mode/project transitions still perform a full
reset. A fixed visible notice explains that the unfinished request was excluded
from model history and already-sent work may finish. Explicit interaction cancel
is necessary between HTTP requests too; aborting only a fetch is insufficient.
Cancellation does not establish native/provider quiescence, release held native
capacity or erase sent data. The notice is not yet explicitly announced through
a live status region; that nonblocking accessibility finding remains deferred.

## Strict image transport intake — 2026-11-08

[frontend/imageAttachment.js](frontend/imageAttachment.js) is one synchronous,
dependency-free classic parser loaded before app.js and side-effect imported by
server.js. Its frozen globalThis.chloqImageAttachment namespace is trusted
application plumbing, not isolation from malicious same-origin/local code. A
missing frontend helper refuses images; ordinary text remains usable. The shared
parser accepts exact image/png, image/jpeg, image/webp, image/heic and image/heif
data URLs, canonical nonempty RFC4648 base64 including zero padding bits, and
decoded byte length at most10MiB. Undefined/null/empty-string execution aliases
mean no image; other types, parameters, whitespace, suffixes and unsupported MIME
refuse with fixed400 IMAGE_INPUT_INVALID/IMAGE_INPUT_UNSUPPORTED or413
IMAGE_INPUT_LIMIT. This validates declared transport, not magic bytes, full image
decoding, factual interpretation or OCR. No transformation or MIME guessing occurs.

Actual picker admission enforces file.type and positive integer file.size before
reading, then exact returned MIME/decoded byte length against captured metadata.
Stale reader callbacks are ignored before validation or cleanup. Failed replacement
clears the former attachment and preserves text. Send revalidates retained images;
known private/local-text image requests refuse locally before planning, retaining
exact editable text/image. Existing #private mode-reset semantics remain. Selected
memory already refused images before draft consumption and retains that policy.

Planning hasImage is absent or boolean; true in effective private mode refuses
400 PRIVATE_IMAGE_UNSUPPORTED before metrics/interaction creation. Execution parses
images before claim/search/credentials, and private/local text image input refuses
before consuming a legitimate task retry. Direct executePrivateTask retains its
local-only unsupported guard. Every admitted Gemini image necessarily supplies
complete inlineData; unsupported input can no longer complete as text-only.
NVIDIA/local vision capability is not added. Both preview allowlists include the
new shared runtime file. The existing15MiB whole execution-body cap remains.
Google's current image-understanding reference lists these five types and20MB
total inline requests; that does not prove every assembled request fits upstream.
Full planning/execution image-byte correspondence, image decoding/quality and
assembled provider-size preflight remain separate work.

## Intact production image planning — 2026-11-13

[backend/executionOrchestrator.js](backend/executionOrchestrator.js) preserves a
normal production image request as one cloud task ID1 with the exact original
prompt. Local text decomposition/validation cannot inspect its pixels and are
bypassed. Existing privacy/memory/history and post-metrics budget checks precede
this policy. Explicit mock/simulated complexity retains its previous separate
behavior. Complexity, adjusted complexity, confidence and web need stay unknown;
metadata identifies intact_image_policy and unverified semantics without claiming
a model validated the request. Existing worker search heuristics still inspect
the whole description, so explicit current-fact image requests can receive both
search evidence and image parts. Ordinary text planning and fallback metadata
remain unchanged. This fixes the designated image consumer; issued image omission,
valid-image substitution and upstream assembled-size admission remain open.

## Issued image presence — 2026-11-13

[backend/interactionBudget.js](backend/interactionBudget.js) optionally binds a
copied set of imageTaskIds during atomic publication. All HTTP plans explicitly
bind [] or [1]; accepted image plans require a cloud nongraph task1. Empty binds
no image for every task; omitted low-level option retains explicit legacy mode.
Malformed/duplicate/nonissued/private/graph image IDs refuse publication. Only
task IDs and Boolean expectations persist, with no image bytes/hash or new store.

Worker HTTP derives imagePresent from the strict parsed attachment; graph HTTP
supplies false after existing image-context guards. Bound claims require a
Boolean and compare before consuming the task or attaching work. Fixed400
INVALID_INTERACTION_IMAGE_PRESENCE and403 INTERACTION_IMAGE_MISMATCH leave the
correct retry available. An echoed client hasImage cannot replace actual data.
Cancel/expiry/close clear the set without reviving cancelled authority; original
clock/context/privacy/family/capacity checks stay. Standalone requests remain
fresh separately bounded work. This requires presence, not byte correspondence:
another supported image can still replace the expected one.

## Conditional credential management — 2026-11-13

[backend/keyStore.js](backend/keyStore.js) exposes listKeySnapshot(): both masked
provider arrays and a domain-separated SHA256 revision of the exact encrypted
envelope bytes from one captured generation. The revision is a ciphertext view
marker, never a raw API-key hash. Absence has an explicit marker. Valid legacy
list/get migration returns the revision of the newly written version2 bytes.
Add acknowledgements describe their exact captured/written generation.

removeKey(provider,index,expectedRevision) requires a supported provider, numeric
nonnegative safe-integer index and64 lowerhex revision before I/O, including
trusted direct callers. The guarded snapshot disables automatic migration:
a stale legacy removal cannot write a new envelope or create master.key. A
mismatch returns409 CHLOQ_KEY_VIEW_STALE before splice/encryption/replacement.
A matching removal publishes version2 once, returning masked rows and its new
revision. Matched out-of-range removal returns removed:false without writing.
Existing invalid-envelope/UTF8/decryption/master errors preserve original data.
HTTP GET/list and Add/Remove use the same snapshot contract; old blind-index
removal requests now refuse400. Normal inference key-pool order is unchanged.

[frontend/app.js](frontend/app.js) binds each row to captured provider/revision/
view generation. Provider changes/new requests revoke old removal controls.
Owned mutation state blocks duplicate sends; stale list/Add/Remove responses
cannot overwrite another view or clear a newer typed key. A stale409 refreshes
the display only; it never retries deletion. Failed operations preserve displayed
masked rows but revoke their authority until reload. No browser key persistence,
new store schema, token registry or ordering feature is added. Management fetches now have the bounded client deadline and explicit recovery
control described under Bounded credential-management UI below.

The compare/write sequence is synchronous within one Node process. It is not
cross-process filesystem CAS: another writer between comparison and rename can
still cause lost updates. Existing multi-instance ownership/durability release
gates remain. Exact restored ciphertext represents the same view, not a unique
historical event. Masked suffixes cannot identify keys; collisions are supported.

## Find within loaded notes — 2026-11-13

The project panel's Find is a display-only projection of explicitly loaded notes,
not retrieval for a model. It matches literal, case-insensitive whitespace-separated
AND terms against note text and copied source label/reference/excerpt only. The
256-UTF16-unit query bound is enforced in markup and JavaScript; overflow shows all
notes with a visible refusal instead of searching a truncated prefix. The existing
32-note snapshot bound remains unchanged. Input/Clear toggles existing article
visibility without controller renders, network/storage, selection reconciliation or
editor/source-draft changes. Hidden selected notes remain active and are counted
explicitly. Busy/error/unloaded states disable Find without claiming stale counts.
Same-generation acknowledgements reapply the query; project/privacy/close generation
changes clear the query and ephemeral search strings. No automatic load, ranking,
semantic recall, source verification or model-quality improvement is implied.

## Explicit direct-cloud request policy — 2026-11-13

Orchestration accepts optional `executionMode`: absent or `balanced` retains the
existing policy; `cloud` deliberately skips local planning, validation and tool
shortcuts. Other values refuse400. The cloud policy reuses the intact-plan builder
and interaction publisher: one original task ID1, cloud hub and bound cloud hint,
unknown difficulty/type/web requirement, unverified semantics and explicit
`execution_mode:cloud` metadata. It is a user choice, not a planner failure or
measured quality/latency optimization. The ordinary pipeline already falls back
to intact cloud work after failed local planning; this adds deliberate control.

Ingress refuses direct cloud with private/sticky-token/current/history-marker or
selected-memory intent before interaction/store acquisition, and refuses effective
mock or supplied simulation. The direct helper independently checks private ALS,
resolved token/marker scope and memory capability before metrics/planning. The
cloud hint remains one of the existing bound worker fields; dropping/changing it
refuses before task claim. Worker greeting opportunism does not override an
explicit cloud hint. Provider failure cannot fall back locally in this policy;
existing Gemini-to-NVIDIA cloud fallback and actual executor disclosure remain.
Images retain ordinary whole attachment/presence admission and vision transport.
No new executor, authority store, provider preflight or native promotion is added.

The browser choice applies to the next request and is captured with its turn.
Private/selected-reference transitions reset it to Standard routing and disable
Direct cloud with the scope reason; leaving scope does not restore the preference.
A forged conflicting control refuses before consuming inputs. A response must
confirm one intact cloud task and policy before browser worker dispatch or draft/
image consumption. Unsupported/refused plans keep the draft and attachment.
Changing the normal choice does not reset chat or alter an in-flight turn. No
browser persistence or actual hybrid/model-usefulness qualification is implied.

## Bounded credential-management UI — 2026-11-13

The three key-management requests in [frontend/app.js](frontend/app.js) share a
15-second client deadline over fetch headers and complete JSON-body parsing.
`credentialJsonRequest` races the complete operation with expiry, aborts its own
transport and always clears its timer; even an abort-ignoring promise cannot hold
the UI indefinitely or later publish a result. This deadline is separate from
model execution/shared interaction budgets. No backend/store/provider change is
introduced.

An uncertain Add/Remove sets a global client recovery gate and revokes the current
view generation, even after switching provider, without replacing a newer provider
status or raw key draft. Save/removal remain disabled until a successful current
list started after recovery obtains a confirmed revision. The separate fixed
recovery notice explains that the request may have completed. Reload saved keys
performs only the existing list GET and preserves input. Old list responses cannot
unlock recovery; old mutation outcomes cannot publish or release a newer owner.
List expiry retains displayed masks as informational and revokes removal authority.
Stale409 still permits its existing display-refresh GET, never a deletion replay.
A fresh snapshot is not proof an earlier request can no longer commit; conditional
revision removal remains mandatory. No rollback, exactly-once or cross-process
atomicity guarantee is added.


## Text-only completion tool payloads — 2026-11-16

`runtimeCompletion` describes native termination independently of answer usability.
`hasUnsupportedToolPayload` in [backend/runtimeCompletion.js](backend/runtimeCompletion.js)
rejects any non-null legacy `function_call` and any non-null `tool_calls` other
than an empty array for text-only consumers. Local plain and metadata callers
refuse before returning content; NVIDIA uses the same predicate. The reasoning
study reports an empty unusable final with `unsupported_tool_payload`, retaining
unverified status. Malformed falsy fields cannot hide an unfinished operation.
Absent/null metadata and empty tool-call arrays preserve ordinary final text.

No model-issued tool is executed. Known native stop still establishes termination
for reservation release; rejecting its text does not imply native work is running.
Explicit capped metadata observations remain possible without a tool payload.
Ordinary text is not passed through the study's thinking-tag parser: literal
code/documentation tags remain text. Model/runtime final-channel compatibility
is a separate unresolved qualification question.

## Outbound authority and repair review — 2026-11-22

[backend/config.js](backend/config.js) validates the web switch and optional cloud switch on load/reload. Unavailable or invalid security settings produce a deny-outbound state; parser excerpts are omitted from logs. [backend/outboundPolicy.js](backend/outboundPolicy.js) binds independent web/cloud booleans through AsyncLocalStorage, intersects nested scopes, and checks current global policy at dispatch. HTTP planning stores a frozen primitive policy on the existing interaction lease before decomposition. Worker permissions may narrow that policy; malformed/widened claims refuse before consuming the issued task. Legacy standalone execution derives a fresh policy. Model needs_web classifies work and cannot grant permissions. Common original-prompt prohibitions only revoke rights; this conservative text matching is not general language understanding and can over-refuse quoted examples. Explicit outboundPermissions is the authoritative API control. Omitted fields preserve ordinary Hybrid/Direct Cloud compatibility; private and selected-memory vetoes remain independent.

Search HTML/API and cloud transports check permissions before dispatch, including native NVIDIA HTTPS and injected transports. Credential resolution checks cloud permission first. A required web task with web denied refuses; lexical search hints alone cannot override a web veto. Trusted raw transport exports retain config-checked diagnostic access outside application scope; these privileged functions are not an HTTP permission authority. Tools-only graphs validate permission claims but have no network executor.

Linux CPU telemetry admits k10temp/coretemp/zenpower CPU-driver readings and selects the hottest valid reading with source identity. Unknown relevant readings or incomplete enumeration return unknown. Generic ACPI/GPU sensors do not establish CPU thermal safety. The85°C ceiling and900MiB floor remain. Windows sensor qualification and physical laptop acceptance remain open. Runtime argv matching requires canonical ordinary six-thread identity and rejects conflicting thread aliases. Existing unowned ordinary-endpoint compatibility remains outside argv-profile qualification. Tool graphs import randomUUID explicitly from node:crypto.

## Private alpha workflow completion — 2026-11-22

The local and cloud search-assisted answer paths share the usable-evidence gate in [backend/evidencePrompt.js](backend/evidencePrompt.js); empty evidence refuses before generation. [frontend/app.js](frontend/app.js) captures Local only or independent search denial and requires explicit permission acknowledgement from the issued plan before consuming a draft. Unavailable required executors/search reject during plan publication. Main input labeling and a separate response-ready status support keyboard/screen-reader navigation without announcing intermediate card updates.

[scripts/install_local_release.mjs](scripts/install_local_release.mjs) uses [scripts/lib/local_release.mjs](scripts/lib/local_release.mjs) to copy a pinned fresh payload into a new private directory. Protected data roots/ancestor markers, no-overwrite and manifest guards apply. An owned durable install marker remains through destination verification and blocks startup until publication. No process/data migration or automatic launch occurs. Same-version cold-reinstall and external-note/paired-key recovery are exercised through actual temporary installations and HTTP. [docs/PRIVATE_ALPHA.md](docs/PRIVATE_ALPHA.md) records acceptance gaps.

Cold native launches now run [scripts/verify_models.mjs](scripts/verify_models.mjs) for the selected tier and companions after runtime holds and before shell-owned stop/start operations. The verifier compares the original resolved asset tuple, GGUF headers, pinned SHA256 and stable descriptor/path identities. Explicitly requested absent tiers fail. The hash helper uses setpriv parent-death protection plus an initial parent identity check. Warm endpoint reuse and the earlier caller-side model stop are separate: this check does not qualify warm identity or preserve every prior model on a failed switch. Large-weight hashing/startup latency under the existing30-second launcher budget remains unmeasured.


## Native lifecycle adapters — 2026-11-22

[backend/runtimeTermination.js](backend/runtimeTermination.js) is the portable
cleanup/recovery boundary: a retained original execution identity goes in; true
means positive evidence that original execution ended; false means unknown and
cannot release capacity. No discovery, replacement PID file or health response
can supply that proof. The current
[backend/platform/linuxRuntimeTermination.js](backend/platform/linuxRuntimeTermination.js)
and [scripts/stop_owned_runtime.py](scripts/stop_owned_runtime.py) implement it
using Linux pidfds: open, verify the original PID/start/boot after opening,
bounded TERM/KILL, and readable-exit confirmation. A changed original identity
means the original is gone and never authorizes signaling its replacement.
Future Windows support must implement the same contract using retained process
handles; it is not implemented. Existing native discovery/launcher tooling is
still Linux-specific. Neither adapter owns the sole capacity ledger.

[backend/runtimeAccess.js](backend/runtimeAccess.js) creates a separate random
runtime bearer in a private0700 directory/0600 regular one-link file. Native argv
and ownership metadata contain its path, never its value. Warm reuse and dispatch
require verified ownership and matching auth/privacy/origin argv. All protected
inventory, template, tokenizer, properties and inference requests carry the
validated header; redirects refuse. Only health detection can be anonymous.
A live unowned listener refuses before any prompt or tokenization content.
The launcher scrubs inherited LLAMA_* options, requests same-origin policy and
disables the web UI. Compatible native binary behavior requires separate
qualification; the actual empty-model b12342 diagnostic is not model promotion.

Local invocation keeps queueing bounded by the caller's timeout, then gives
initialization at most90000ms including hashing/launch/readiness, then a fresh
caller inference allowance. The original interaction still expires at180000ms;
no phase refreshes it. Cancellation does not detach warm-up. Ownership
registration/cleanup can outlive caller detachment inside the bounded queue.
Startup polling rechecks thermal/RAM admission; no unsupported temperature is
invented. Public and private permissions and native launch holds are unchanged.


[backend/runtimeLaunch.js](backend/runtimeLaunch.js) owns the portable startup
handoff contract; [backend/platform/linuxRuntimeLaunch.js](backend/platform/linuxRuntimeLaunch.js)
retains the original foreground launch process until native ownership is
published. The managed launcher execs its guard rather than detaching it. The
native child waits for a grant until a unique private launch record is written
and fsynced. Failed startup first confirms original launcher/guard exit, then
confirms original native exit from that record. An absent record after guard exit
proves native execution never began; corrupt/unreadable state remains unknown.
The core retains the adapter's startup-recovery capability and blocks later work
until recovery succeeds. A changed global PID file cannot redirect recovery.
This protocol does not assert cleanup of arbitrary subprocess trees. Future
Windows startup must offer equivalent retained-handle and publication guarantees.

[backend/runtimeObservation.js](backend/runtimeObservation.js) now centralizes
Linux process, executable, model-tier and optional RSS checks for the resident
model registry and the local runtime. It rechecks identity after reading those
details. On Windows it returns unavailable without reading Linux records.
An observation is not an authorization or a cleanup receipt and cannot clear
held capacity. Windows native inference remains disabled.

## Native planning response contracts — 2026-11-23

[backend/planningResponse.js](backend/planningResponse.js) supplies immutable,
application-owned JSON schemas for native planner and validator responses.
[backend/modelInvocation.js](backend/modelInvocation.js) selects them by the
already validated invocation purpose; ordinary workers retain their previous
output mode. The planner's reasoning-type vocabulary is shared with
[backend/taskDecomposer.js](backend/taskDecomposer.js). Dependency, sequential-ID
and output parsing checks still run after generation. The validator prompt now
names the exact valid/confidence/issues contract its parser requires.

This repairs an observed native response-contract failure. A schema cannot prove
that a plan preserves instructions, that confidence is calibrated, or that an
answer is correct. Both false validation and confidence below the existing
threshold still refuse task rewriting. Unknown model capability, outbound
permissions, private execution, hardware admission and owned-process cleanup
remain independent gates. Diagnostic b12342 model runs do not promote a held
production runtime or establish Windows or physical-laptop acceptance.
