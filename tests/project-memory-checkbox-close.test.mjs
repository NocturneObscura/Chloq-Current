import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as memory from '../frontend/projectMemory.js';

const panelSource=fs.readFileSync(new URL('../frontend/projectMemoryPanel.js',import.meta.url),'utf8')
  .replace(/^import[^\n]+\n/,'');
function fixture(t,accept=false) {
  const elements=new Map(), prompts=[];
  class Element extends EventTarget {
    value='';checked=false;open=false;hidden=false;classList={toggle(){}};
    append(){} replaceChildren(){} querySelector(selector){return element(selector);}
  }
  function element(id) {
    if(!elements.has(id))elements.set(id,new Element());
    return elements.get(id);
  }
  element('project-memory-panel').open=true;
  element('memory-project-input').value='test-project';
  const normal={privateMode:false};
  const window={getConversationPrivacyState:()=>normal,confirm:message=>{prompts.push(message);return accept;}};
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({
    ok:true,project:{projectId:'test-project',enabled:false,revision:null,notes:[]},
  })));
  vm.runInNewContext(panelSource,{...memory,window,document:{getElementById:element,createElement:()=>new Element()}});
  const checkbox=element('memory-open-toggle'), draft=element('memory-note-text'),editor=element('memory-editor');
  const toggle=checked=>{checkbox.checked=checked;checkbox.dispatchEvent(new Event('change'));};
  const open=async()=>{toggle(true);await new Promise(resolve=>setImmediate(resolve));assert.equal(editor.hidden,false);};
  const type=value=>{draft.value=value;draft.dispatchEvent(new Event('input'));};
  return {checkbox,draft,editor,prompts,toggle,open,type,window,element};
}

test('cancelling checkbox close preserves the unsaved draft and checked state',async t=>{
  const ui=fixture(t);
  await ui.open();
  ui.type('Unsaved field note');
  ui.toggle(false);
  assert.equal(ui.prompts.length,1,'dirty checkbox close must ask before discarding');
  assert.equal(ui.checkbox.checked,true);
  assert.equal(ui.editor.hidden,false);
  assert.equal(ui.draft.value,'Unsaved field note');
});

test('confirming checkbox close discards the draft and reopens empty',async t=>{
  const ui=fixture(t,true);
  await ui.open();
  ui.type('Unsaved field note');
  ui.toggle(false);
  assert.equal(ui.prompts.length,1);
  assert.equal(ui.checkbox.checked,false);
  assert.equal(ui.editor.hidden,true);
  await ui.open();
  assert.equal(ui.draft.value,'');
});

test('pristine checkbox close and privacy revocation never prompt',async t=>{
  const ui=fixture(t);
  await ui.open();
  ui.toggle(false);
  assert.equal(ui.editor.hidden,true);
  await ui.open();
  ui.type('Unsaved field note');
  ui.window.chloqMemoryPrivacyChanged({privateMode:true});
  assert.equal(ui.editor.hidden,true);
  assert.equal(ui.checkbox.checked,false);
  assert.equal(ui.draft.value,'');
  assert.deepEqual(ui.prompts,[]);
});
