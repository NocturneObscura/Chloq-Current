import {createProjectMemoryController,createProjectMemorySelection,createProjectCatalogController,prepareSearchSourceDraft,projectNoteSizeIssue} from './projectMemory.js';

const panel=document.getElementById('project-memory-panel');
if(panel) {
  const element=id=>document.getElementById(id);
  const project=element('memory-project-input'),open=element('memory-open-toggle'),status=element('memory-status');
  const list=element('memory-notes-list'),editor=element('memory-editor'),title=element('memory-editor-title');
  const text=element('memory-note-text'),label=element('memory-source-label'),reference=element('memory-source-reference');
  const excerpt=element('memory-source-excerpt'),approve=element('memory-approve'),save=element('memory-save-button');
  const reload=element('memory-reload-button'),fresh=element('memory-new-button'),forget=element('memory-forget-button');
  const useNote=element('memory-use-note-source');
  const find=element('memory-find-input'),findClear=element('memory-find-clear'),findStatus=element('memory-find-status');
  const catalogShow=element('memory-catalog-show'),catalogClear=element('memory-catalog-clear');
  const chooser=element('memory-project-chooser'),catalogStatus=element('memory-catalog-status');
  const transitionStatus=element('memory-project-transition-status');
  let findRows=[],findAvailable=false;
  function resetFind() {find.value='';findRows=[];findAvailable=false;}
  function applyFind() {
    find.disabled=!findAvailable;findClear.disabled=!findAvailable||find.value==='';
    if(!findAvailable){findStatus.textContent='Open and load notes successfully to use Find.';return;}
    const overlong=find.value.length>256;
    const terms=overlong?[]:find.value.toLowerCase().split(/\s+/u).filter(Boolean);
    const selected=selection.snapshot().selection;
    let shown=0,hiddenSelected=0;
    for(const row of findRows) {
      row.article.hidden=!terms.every(term=>row.searchableText.includes(term));
      if(!row.article.hidden)shown++;
      else if(selected?.noteIds.includes(row.id))hiddenSelected++;
    }
    findStatus.textContent=(overlong?'Find is limited to 256 characters. No filter applied. ':'')
      +`${shown} of ${findRows.length} loaded notes shown.`
      +(hiddenSelected?` ${hiddenSelected} selected note${hiddenSelected===1?'':'s'} hidden by Find; still active for local-only chat.`:'');
  }
  const assertedHash=element('memory-source-asserted-hash');
  const selectionBadge=element('memory-selection-badge'),selectionText=element('memory-selection-text');
  const selectionStatus=element('memory-selection-status'),clearSelection=element('memory-selection-clear');
  const selection=createProjectMemorySelection({onChange:(_snapshot,transition)=>{
    window.chloqMemorySelectionChanged?.(transition);renderSelection();
  }});
  window.getProjectMemorySelection=()=>selection.snapshot();
  function renderSelection() {
    const state=selection.snapshot(),selected=state.selection;
    selectionBadge.hidden=!selected;
    selectionText.textContent=selected?`${selected.projectId} · ${selected.noteIds.length} approved note${selected.noteIds.length===1?'':'s'} · revision ${selected.revision}. Local-only answers; no cloud fallback or external search.`:'';
    selectionStatus.textContent=state.error==='MEMORY_CONTEXT_TOO_LARGE'
      ?'These whole notes are too large together. The previous selection remains; select fewer notes. Nothing was shortened.'
      :state.error?'This note is not available for selection. Reload saved notes.':'';
  }
  const errors={
    MEMORY_PRIVATE_FORBIDDEN:'Private or private-marked material cannot be loaded or saved as project notes.',
    MEMORY_REQUEST_INVALID:'Check the project name, note, source and approval before saving.',
    MEMORY_RECORD_TOO_LARGE:'This note and its source are too large. Shorten them explicitly before saving.',
    MEMORY_PAYLOAD_TOO_LARGE:'This request is too large. Nothing was shortened automatically.',
    MEMORY_QUOTA_EXCEEDED:'Project storage is full. Review or delete saved notes before adding more.',
    MEMORY_REVISION_CONFLICT:'The project changed elsewhere. Reload before editing or saving again.',
    MEMORY_NOTE_NOT_FOUND:'This note no longer exists. Reload the project.',
    MEMORY_COMMIT_UNCERTAIN:'The save outcome is uncertain. Reload to check it before trying again.',
    MEMORY_RECOVERY_REQUIRED:'Storage has an active or interrupted writer. Wait for it to finish; unresolved storage needs reviewed recovery.',
    MEMORY_STORE_BUSY:'Storage is busy. Wait for the current reader/writer. If this persists after restart, the documented preservation command can copy committed notes without clearing locks.',
    MEMORY_STORAGE_UNSAFE:'The storage location is unsafe. No automatic repair was attempted.',
    MEMORY_STORAGE_CORRUPT:'Saved data could not be validated. Restore it through reviewed recovery; it was not reset.',
    MEMORY_STORAGE_UNAVAILABLE:'Local storage is unavailable. Check it before trying again.',
    MEMORY_REQUEST_EXPIRED:'The operation expired. Reload to check the current saved state.',
    MEMORY_REQUEST_FAILED:'The request failed. Reload to check saved state before trying again.'
  };
  const draftStatus=element('memory-source-draft-status');
  let controller,catalog,privacyScope={},transitionOwner=0,editingId=null,seenGeneration=-1,dirty=false,capture=null,sourceSaveInFlight=false;
  function catalogAllowed() {
    const state=controller?.snapshot();
    return Boolean(panel.open&&state&&!state.privateMode&&!state.busy&&window.getConversationPrivacyState?.()?.privateMode===false);
  }
  function catalogControls() {
    const state=catalog?.snapshot();
    catalogShow.disabled=!catalogAllowed();
    chooser.disabled=!catalogAllowed()||Boolean(state?.busy)||!state?.projects.length;
    catalogClear.disabled=!state||(!state.busy&&!state.projects.length&&state.status==='closed');
  }
  function renderCatalog(state) {
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Choose a saved project';
    chooser.replaceChildren(placeholder);chooser.value='';
    for(const id of state.projects) {
      const option=document.createElement('option');option.value=id;option.textContent=id;chooser.append(option);
    }
    catalogShow.textContent=state.projects.length?'Refresh saved projects':'Show saved projects';
    const retry='Try Show saved projects again. Your notes and draft are unchanged.';
    catalogStatus.textContent=state.error?'Could not list saved projects. '+(
      ['MEMORY_REQUEST_FAILED','MEMORY_REQUEST_EXPIRED'].includes(state.error)?retry:errors[state.error]??retry)
      :state.status==='loading'?'Checking saved project records…'
      :state.status==='empty'?'No saved projects found on this device. Enter a project name to create notes.'
      :state.status==='loaded'?'Choose a project name, then open its notes explicitly.':'Project list cleared. Show saved projects explicitly to list names.';
    catalogControls();
  }
  function syncProjectControls() {
    const id=controller.snapshot().projectId;project.value=id;
    chooser.value=catalog?.snapshot().projects.includes(id)?id:'';
  }
  function pristineProjectTarget() {
    return !editingId&&!dirty&&!capture&&!sourceSaveInFlight&&!approve.checked&&text.value===''
      &&label.value==='My project note'&&reference.value===''&&excerpt.value===''&&assertedHash.value==='';
  }
  function changeProject(candidate) {
    const state=controller.snapshot();
    if(candidate===state.projectId){syncProjectControls();return;}
    const refuse=message=>{syncProjectControls();transitionStatus.textContent=message;};
    if(typeof candidate!=='string'||!/^[a-z][a-z0-9_-]{0,47}$/.test(candidate))return refuse('Use a valid project name. Your current project and draft are preserved.');
    if(state.privateMode||window.getConversationPrivacyState?.()?.privateMode!==false)return refuse('Project changes are unavailable in private conversations.');
    if(state.busy)return refuse('Finish saving or loading before changing project. Your draft is preserved.');
    if(!pristineProjectTarget())return refuse('Your draft is preserved. Save it or use New note before changing project.');
    const owner=++transitionOwner,token=window.getConversationPrivacyState?.()?.privacyToken??null;
    const current=()=>{
      const now=controller.snapshot();
      return owner===transitionOwner&&now.generation===state.generation&&now.projectId===state.projectId
        &&!now.privateMode&&!now.busy&&window.getConversationPrivacyState?.()?.privateMode===false
        &&(window.getConversationPrivacyState?.()?.privacyToken??null)===token&&pristineProjectTarget();
    };
    const check=()=>{if(current())return true;syncProjectControls();return false;};
    transitionStatus.textContent='';catalog.clear();if(!check())return;
    window.chloqProjectContextChanged?.();if(!check())return;
    window.chloqSourceContextChanged?.();if(!check())return;
    selection.clear();if(!check())return;
    controller.setProject(candidate);syncProjectControls();
  }
  const refreshSources=()=>window.chloqSearchSources?.refreshDraftAvailability();
  function clearDraft() {
    editingId=null;dirty=false;capture=null;draftStatus.textContent='';text.value='';label.value='My project note';reference.value='';excerpt.value='';assertedHash.value='';approve.checked=false;
    title.textContent='New approved note';refreshSources();
  }
  function edit(note) {
    capture=null;dirty=true;draftStatus.textContent='';editingId=note.id;text.value=note.text;label.value=note.source.label;reference.value=note.source.reference;
    excerpt.value=note.source.excerpt;assertedHash.value=note.source.assertedSha256??'';approve.checked=false;title.textContent='Edit approved note';text.focus();refreshSources();
  }
  function availability() {
    if(!controller)return {ok:false,message:'Open and load project notes explicitly first.'};
    const state=controller.snapshot();
    if(!panel.open||!state.enabled||state.privateMode||state.busy||state.error
      ||!['loaded','saved','deleted'].includes(state.status)||window.getConversationPrivacyState?.()?.privateMode!==false||selection.snapshot().selection)
      return {ok:false,message:'Open and load normal project notes first; finish or reload any pending operation.'};
    if(editingId||dirty||capture||text.value!==''||label.value!=='My project note'||reference.value!==''||excerpt.value!==''||assertedHash.value!==''||approve.checked)
      return {ok:false,message:'Your existing draft is preserved. Use New note explicitly before preparing another source.'};
    return {ok:true};
  }
  function reconcileSourceDraft(state=controller?.snapshot()) {
    if(!capture)return true;
    const ownAck=sourceSaveInFlight&&state?.status==='saved';
    if(capture.isCurrent()&&panel.open&&state.enabled&&!state.privateMode&&!state.error
      &&state.projectId===capture.projectId&&state.generation===capture.generation
      &&(ownAck||state.revision===capture.revision)&&(!state.busy||sourceSaveInFlight)
      &&window.getConversationPrivacyState?.()?.privateMode===false&&!selection.snapshot().selection)return true;
    const pending=sourceSaveInFlight;clearDraft();
    if(pending)controller.close(); // Abort cannot undo an already committed save.
    draftStatus.textContent=pending?'Source draft cleared. A save already sent may have committed; reopen and reload notes to check.':'Source draft cleared because its source or project context changed. Nothing was saved by clearing it.';
    return !pending;
  }
  function prepareSourceDraft(candidate,isCurrent) {
    const allowed=availability();if(!allowed.ok)return allowed;
    if(typeof isCurrent!=='function'||!isCurrent())return {ok:false,message:'This retrieved source is no longer available.'};
    const projected=prepareSearchSourceDraft(candidate);if(!projected.ok)return projected;
    const state=controller.snapshot();
    for(const[name,value]of Object.entries(projected.source)) {
      const detached=document.createElement(name==='excerpt'?'textarea':'input');
      if(name!=='excerpt')detached.type='text';detached.value=value;
      if(detached.value!==value)return {ok:false,message:'This source contains line breaks or characters the editor would change. Copy it manually and review any edits; nothing was shortened.'};
    }
    if(!isCurrent()||!availability().ok)return {ok:false,message:'The source or target changed; prepare it again explicitly.'};
    capture={projectId:state.projectId,generation:state.generation,revision:state.revision,isCurrent};dirty=true;
    text.value='';label.value=projected.source.label;reference.value=projected.source.reference;excerpt.value=projected.source.excerpt;
    assertedHash.value='';approve.checked=false;title.textContent='Review source and write your note';
    draftStatus.textContent='Source copied into an unapproved draft. Write your note, review all fields, then approve and Save. Source text is not independently verified.';
    text.focus();refreshSources();return {ok:true,message:'Source prepared as an unapproved project note draft. Review the editor before saving.'};
  }
  function button(caption,handler,disabled) {
    const node=document.createElement('button');node.type='button';node.textContent=caption;node.disabled=disabled;node.addEventListener('click',handler);return node;
  }
  function render(state) {
    if(state.busy)catalog?.clear();
    if(!reconcileSourceDraft(state))return;
    if(seenGeneration!==state.generation){resetFind();clearDraft();seenGeneration=state.generation;}
    open.checked=state.enabled;open.disabled=state.privateMode;project.disabled=state.privateMode||state.busy;
    catalogControls();
    const unavailable=!state.enabled||state.privateMode||state.busy;
    reload.disabled=unavailable;fresh.disabled=unavailable;forget.disabled=unavailable||state.revision===null;
    const needsReload=['MEMORY_REVISION_CONFLICT','MEMORY_COMMIT_UNCERTAIN','MEMORY_NOTE_NOT_FOUND','MEMORY_REQUEST_EXPIRED'].includes(state.error);
    save.disabled=unavailable||needsReload;
    editor.hidden=!state.enabled||state.privateMode;
    for(const field of [text,label,reference,excerpt,assertedHash,approve,useNote])field.disabled=unavailable;
    const messages={closed:'Closed. Open notes explicitly to load them.',private:'Unavailable in private conversations.',
      loading:'Loading saved notes…',saving:'Saving approved note…',deleting:'Deleting note…',forgetting:'Deleting project notes…',
      saved:'Saved on this device.',deleted:'Note deleted.',forgotten:'Saved notes and copied sources deleted for this project.',
      loaded:state.notes.length?`${state.notes.length} saved note${state.notes.length===1?'':'s'} on this device.`:'No saved notes yet.'};
    status.textContent=state.error?(errors[state.error]??errors.MEMORY_REQUEST_FAILED):(messages[state.status]??'');
    status.classList.toggle('memory-error',Boolean(state.error));
    if(state.enabled&&!state.busy)selection.reconcile({projectId:state.projectId,enabled:state.revision!==null,revision:state.revision,notes:state.notes});
    const selected=selection.snapshot().selection;renderSelection();
    findRows=[];list.replaceChildren();
    findAvailable=panel.open&&state.enabled&&!state.privateMode&&!state.busy&&!state.error&&state.revision!==null
      &&['loaded','saved','deleted'].includes(state.status);
    for(const note of state.notes) {
      const article=document.createElement('article');article.className='memory-note';
      const choice=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='memory-select-note';
      checkbox.checked=Boolean(selected?.projectId===state.projectId&&selected.revision===state.revision&&selected.noteIds.includes(note.id));
      const noteBytes=state.selectionSizing?.notes?.find(row=>row.id===note.id)?.bytes;
      const fits=Number.isInteger(noteBytes)&&state.selectionSizing.baseBytes+noteBytes<=1024;
      checkbox.disabled=unavailable||!fits;
      checkbox.addEventListener('change',()=>{
        selection.select({projectId:state.projectId,enabled:state.revision!==null,revision:state.revision,notes:state.notes},state.selectionSizing,note.id,checkbox.checked);
        render(state);
      });
      const caption=document.createElement('span');caption.textContent=fits?' Use whole note and distinct source text for local-only chat':' Note and source text are too large for chat; edit explicitly';
      choice.append(checkbox,caption);article.append(choice);
      const content=document.createElement('p');content.className='memory-note-text';content.textContent=note.text;article.append(content);
      const source=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Copied source · '+note.source.label;
      const body=document.createElement('p');body.textContent=note.source.excerpt;
      const metadata=document.createElement('p');metadata.className='memory-source-metadata';
      const disclosure=document.createElement('p');disclosure.textContent='Chat receives the whole note and any different copied source text. Citation details below stay saved here.';
      metadata.textContent=`Reference: ${note.source.reference||'Not supplied'}\nSaved revision: ${note.revision}\nSource ID: ${note.source.id}\nExcerpt SHA256: ${note.source.excerptSha256}\nNot independently verified.`;
      if(note.source.assertedSha256)metadata.textContent+='\nSupplied source SHA256 assertion: '+note.source.assertedSha256;
      source.append(summary,body,disclosure,metadata);article.append(source);
      const actions=document.createElement('div');actions.className='memory-actions';
      actions.append(button('Edit note',()=>edit(note),unavailable),button('Delete note',async()=>{
        const editingDeletedNote=editingId===note.id;
        const generation=controller.snapshot().generation;
        if(await controller.remove(note.id)&&editingDeletedNote&&editingId===note.id&&
            controller.snapshot().generation===generation)clearDraft();
      },unavailable));article.append(actions);list.append(article);
      if(findAvailable)findRows.push({id:note.id,article,searchableText:[note.text,note.source.label,note.source.reference,note.source.excerpt].join('\n').toLowerCase()});
    }
    applyFind();
    if(['loaded','saved','deleted','forgotten','closed','private'].includes(state.status))
      panel.querySelector('.memory-body').scrollTop=0;
    refreshSources();
  }
  controller=createProjectMemoryController({render,beforeMutation:projectId=>selection.beforeMutation(projectId)});
  catalog=createProjectCatalogController({render:renderCatalog,isAllowed:catalogAllowed});
  window.chloqProjectMemoryDraft={availability,prepare:prepareSourceDraft,reconcile:()=>reconcileSourceDraft()};
  controller.setProject(project.value);
  const privacy=scope=>{transitionOwner++;privacyScope=scope?.privacyToken!=null?{privacyToken:scope.privacyToken}:{};catalog.clear();selection.clear();controller.setPrivacy(scope);catalogControls();};
  window.chloqMemoryPrivacyChanged=privacy;
  privacy(typeof window.getConversationPrivacyState==='function'?window.getConversationPrivacyState():{privateMode:true});
  project.addEventListener('change',()=>changeProject(project.value));
  chooser.addEventListener('change',()=>{
    const candidate=chooser.value;
    if(candidate===''||!catalog.snapshot().projects.includes(candidate)){syncProjectControls();return;}
    project.value=candidate;project.dispatchEvent(new Event('change',{bubbles:true}));
  });
  catalogShow.addEventListener('click',()=>{if(catalogAllowed())catalog.show(privacyScope);});
  catalogClear.addEventListener('click',()=>catalog.clear());
  clearSelection.addEventListener('click',()=>{selection.clear();render(controller.snapshot());});
  function allowUserClose() {
    const state=controller.snapshot();
    const draftAtRisk=panel.open&&state.enabled&&(!state.busy||state.status==='loading')&&!state.privateMode&&!capture&&
      window.getConversationPrivacyState?.()?.privateMode===false&&!pristineProjectTarget();
    return !draftAtRisk||window.confirm('Discard your unsaved note draft and close project notes?');
  }
  open.addEventListener('change',()=>{
    if(open.checked)controller.open();
    else if(allowUserClose())controller.close();
    else open.checked=controller.snapshot().enabled;
  });
  // Mouse and keyboard activate the native summary via click. Only an unconfirmed
  // user gesture is cancelled; an actual close always revokes the controller.
  panel.querySelector(':scope > summary')?.addEventListener('click',event=>{
    if(!allowUserClose())event.preventDefault();
  });
  panel.addEventListener('toggle',()=>{if(!panel.open){catalog.clear();controller.close();}catalogControls();});
  reload.addEventListener('click',()=>controller.reload());fresh.addEventListener('click',clearDraft);
  find.addEventListener('input',applyFind);
  findClear.addEventListener('click',()=>{if(!findAvailable)return;find.value='';applyFind();find.focus();});
  for(const field of [text,label,reference,excerpt,assertedHash])
    for(const event of ['input','change'])field.addEventListener(event,()=>{dirty=true;approve.checked=false;if(capture)draftStatus.textContent='Edited draft: review and approve the current fields before saving. Source edits are your assertions.';refreshSources();});
  approve.addEventListener('change',refreshSources);
  useNote.addEventListener('click',()=>{dirty=true;excerpt.value=text.value;approve.checked=false;refreshSources();});
  editor.addEventListener('submit',async event=>{
    event.preventDefault();
    if(capture){reconcileSourceDraft();if(!capture)return;}
    const note={text:text.value,approved:approve.checked,source:{label:label.value,reference:reference.value,excerpt:excerpt.value,
      ...(assertedHash.value?{assertedSha256:assertedHash.value}:{})},...(editingId?{id:editingId}:{})};
    if(capture){const issue=projectNoteSizeIssue(note);if(issue){approve.checked=false;draftStatus.textContent=issue;return;}}
    sourceSaveInFlight=Boolean(capture);
    try{if(await controller.save(note))clearDraft();}finally{sourceSaveInFlight=false;refreshSources();}
  });
  forget.addEventListener('click',async()=>{
    if(window.confirm('Delete all saved notes and copied sources for this project? This cannot be undone here.'))
      if(await controller.forgetProject())clearDraft();
  });
}
