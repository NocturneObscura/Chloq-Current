import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {frontend} from './fixtures/final-memory-harness.mjs';

test('image opener is a labeled native button and opens the existing picker once without sending',()=>{
  const html=fs.readFileSync(new URL('../frontend/index.html',import.meta.url),'utf8');
  const button=/<button\b[^>]*id="image-upload-trigger"[^>]*>\s*Image\s*<\/button>/.exec(html)?.[0];
  assert.match(button??'',/type="button"/);
  assert.match(button,/aria-label="Attach image"/);
  assert.match(html,/<button\b[^>]*id="send-button"[^>]*aria-label="Send message"/);
  assert.doesNotMatch(html,/<svg\b/i);
  const f=frontend();let opens=0;
  f.get('image-upload-input').click=()=>opens++;
  f.get('image-upload-trigger').listeners.click();
  assert.equal(opens,1);
  assert.equal(f.requests.length,0);
});
