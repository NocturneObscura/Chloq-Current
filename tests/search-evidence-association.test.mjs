import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWeb} from '../backend/webSearch.js';
const snippet='PUBLIC_SECOND_SNIPPET belongs to its own search result.';
const link=(name,attrs='')=>`<a ${attrs} class="result__a" href="https://example.org/${name}">${name}</a>`;
const record=(name,body,attrs='class="result results_links"')=>`<div ${attrs}><div class="result__body">${link(name)}${body}</div></div>`;
const excerpt=text=>`<div class="result__snippet">${text}</div>`;
async function lookup(html,{api={},maxResults=5,withMetadata=false}={}){
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url)=>{calls.push(String(url));if(String(url)==='https://html.duckduckgo.com/html/')return new Response(html);
  if(String(url).startsWith('https://api.duckduckgo.com/'))return new Response(JSON.stringify(api));throw Error('Unmocked search network forbidden');};
 try{return {rows:await searchWeb('PUBLIC association fixture',maxResults,{withMetadata}),calls};}finally{globalThis.fetch=original;}
}
test('complete result containers remain paired, with ordinary nested divs',async()=>{
 const {rows}=await lookup(record('first',excerpt('PUBLIC first complete snippet.'))+record('second',`<div>ordinary nested body</div>${excerpt(snippet)}`));
 assert.deepEqual(rows.map(r=>[r.url,r.snippet]),[['https://example.org/first','PUBLIC first complete snippet.'],['https://example.org/second',snippet]]);
});
test('missing first or middle snippets cannot shift a later source onto another URL',async()=>{
 for(const html of [record('first','')+record('second',excerpt(snippet)),
  record('first',excerpt('PUBLIC first complete snippet.'))+record('middle','')+record('second',excerpt(snippet))]){
  const {rows}=await lookup(html);assert.ok(rows.some(r=>r.url==='https://example.org/second'&&r.snippet===snippet));
  assert.ok(!rows.some(r=>r.url!=='https://example.org/second'&&r.snippet===snippet));
 }
});
test('unwrapped ambiguous rows fall through to structured API instead of guessing attribution',async()=>{
 const {rows,calls}=await lookup(link('first')+link('second')+excerpt(snippet),
  {api:{Heading:'PUBLIC API source',AbstractURL:'https://example.org/api',AbstractText:'PUBLIC structured API snippet with its own URL.'}});
 assert.equal(calls.length,2);assert.deepEqual(rows,[{url:'https://example.org/api',title:'PUBLIC API source',snippet:'PUBLIC structured API snippet with its own URL.'}]);
});
test('missing, duplicate, nested or unclosed result blocks never borrow an adjacent snippet',async()=>{
 const good=record('good',excerpt('PUBLIC good complete snippet.'));
 const bad=[record('bad',excerpt(snippet)+excerpt('PUBLIC duplicate snippet.')),
  record('bad',link('other')+excerpt(snippet)),record('outer',record('inner',excerpt(snippet))),
  '<div class="result">'+link('bad')+excerpt(snippet),
  record('bad',excerpt(snippet),'class="not-result result__body"')];
 for(const html of bad){const {rows}=await lookup(html+good);assert.ok(rows.every(r=>r.url==='https://example.org/good'));}
});
test('comments/raw text and quoted angle brackets cannot introduce fake result boundaries',async()=>{
 const fake=record('fake',excerpt('PUBLIC fake snippet that must stay inert.'));
 const html=`<!--${fake}--><script>const x=${JSON.stringify(fake)}</script><style>${fake}</style>`
  +record('second',excerpt(snippet),'data-check=">" class="result results_links"');
 const {rows}=await lookup(html);assert.deepEqual(rows.map(r=>r.url),['https://example.org/second']);assert.equal(rows[0].snippet,snippet);
});
test('class tokens, attribute order, anchor snippets and redirect decoding are supported',async()=>{
 const target='https://example.org/paired?x=1&y=2';
 const html=`<div class='result results_links'><a href="//duckduckgo.com/l/?uddg=${encodeURIComponent(target)}" class='extra result__a'>PUBLIC &amp; title</a>`
  +`<a href="${target.replace('&','&amp;')}" class='result__snippet'>${snippet}</a></div>`;
 const {rows}=await lookup(html);assert.deepEqual(rows,[{url:target,title:'PUBLIC & title',snippet}]);
});
test('raw/RCDATA and inert containers cannot manufacture result fields or result blocks',async()=>{
 const fake=record('fake',excerpt('PUBLIC fake snippet that must remain inert.'));
 const good=record('good',excerpt('PUBLIC good complete snippet.'));
 for(const name of ['iframe','xmp','noembed','noframes','title','textarea','script','style','template','select','svg','math']){
  const {rows}=await lookup(`<${name}>${fake}</${name}>`+good);
  assert.deepEqual(rows.map(r=>r.url),['https://example.org/good'],name);
 }
 const {rows}=await lookup(record('fake','<iframe>'+excerpt(snippet)+'</iframe>')+good);
 assert.deepEqual(rows.map(r=>r.url),['https://example.org/good']);
 const nested=await lookup('<template><template></template>'+fake+'</template>'+good);
 assert.ok(!nested.rows.some(r=>r.url==='https://example.org/fake'));
 const plain=await lookup('<plaintext>'+fake+'</plaintext>'+good);assert.deepEqual(plain.rows,[]);
});
test('HTML class/attribute separators are ASCII whitespace, never NBSP',async()=>{
 for(const attrs of ['class="nonresult\u00a0result"','data-x=foo\u00a0class=result']){
  const {rows}=await lookup(record('fake',excerpt(snippet),attrs));assert.deepEqual(rows,[],attrs);
 }
 const {rows}=await lookup('<div\u00a0class="result">'+link('fake')+excerpt(snippet)+'</div>');assert.deepEqual(rows,[]);
});
test('quoted attribute text is not visible source text; mathematical angle brackets survive',async()=>{
 const html='<div class="result"><a class="result__a" href="https://example.org/second"><span title=">PUBLIC_ATTRIBUTE_ONLY_MARKER">PUBLIC visible title</span></a>'
  +'<div class="result__snippet"><span title=">PUBLIC_ATTRIBUTE_ONLY_MARKER">PUBLIC visible text: 2 < 3 and 4 > 1.</span></div></div>';
 const {rows}=await lookup(html);assert.equal(rows.length,1);assert.equal(rows[0].title,'PUBLIC visible title');
 assert.equal(rows[0].snippet,'PUBLIC visible text: 2 < 3 and 4 > 1.');assert.ok(!JSON.stringify(rows).includes('PUBLIC_ATTRIBUTE_ONLY_MARKER'));
});

test('malformed redirect decoding cannot discard or borrow a later complete result',async()=>{
 const bad='<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=%ZZ">Bad wrapper</a>'+excerpt(snippet)+'</div>';
 const {rows}=await lookup(bad+record('good',excerpt('PUBLIC good complete snippet.')));
 assert.deepEqual(rows.map(r=>r.url),['https://example.org/good']);
});
test('unsupported/over-budget markup uses bounded structured API rows with their own text',async()=>{
 const api={Heading:'PUBLIC abstract',AbstractURL:'https://example.org/abstract',AbstractText:'PUBLIC abstract with paired source.',
  RelatedTopics:Array.from({length:6},(_,i)=>({Text:'PUBLIC topic '+i+' has its own snippet.',FirstURL:'https://example.org/topic-'+i}))};
 const {rows,calls}=await lookup('<div>'.repeat(20001),{api,maxResults:2});
 assert.equal(calls.length,2);assert.deepEqual(rows.map(r=>r.url),['https://example.org/abstract','https://example.org/topic-0']);
 assert.equal(rows[1].snippet,api.RelatedTopics[0].Text);
});

test('metadata adapter records actual acquisition/time once and preserves legacy array callers',async()=>{
 const html=record('second',excerpt(snippet));
 const a=await lookup(html,{withMetadata:true});assert.equal(a.rows.acquisition,'duckduckgo_html');
 assert.equal(a.rows.retrievedAt,new Date(a.rows.retrievedAt).toISOString());assert.equal(a.calls.length,1);
 assert.deepEqual(a.rows.results,(await lookup(html)).rows);assert.ok(Object.isFrozen(a.rows.results[0]));
 const b=await lookup('',{withMetadata:true,api:{AbstractText:snippet,AbstractURL:'https://example.org/api',Heading:'API'}});
 assert.equal(b.rows.acquisition,'duckduckgo_api');assert.equal(b.calls.length,2);assert.equal(b.rows.results[0].snippet,snippet);
 const empty=(await lookup('',{withMetadata:true})).rows;assert.deepEqual(empty,{results:[],acquisition:null,retrievedAt:null,outcome:'no_supported_rows'});
});
