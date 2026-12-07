import test from 'node:test';import assert from 'node:assert/strict';import '../frontend/imageAttachment.js';
const {parseImageDataUrl:parse,IMAGE_MIME_TYPES,MAX_IMAGE_BYTES}=globalThis.chloqImageAttachment;
const url=(data,mime='image/png')=>`data:${mime};base64,${data}`;
test('explicit no-image aliases and immutable transport declaration',()=>{
 for(const v of [undefined,null,''])assert.equal(parse(v),null);
 assert.ok(Object.isFrozen(globalThis.chloqImageAttachment));assert.ok(Object.isFrozen(IMAGE_MIME_TYPES));
 for(const mime of IMAGE_MIME_TYPES){const result=parse(url('YQ==',mime));assert.deepEqual(result,{mimeType:mime,data:'YQ==',byteLength:1});assert.ok(Object.isFrozen(result));}
 for(const[data,length]of [['YWI=',2],['YWJj',3],['AAECAwQF',6]])assert.equal(parse(url(data)).byteLength,length);
});
test('whole canonical encoding rejects invalid suffix, alphabet, header and padding bits',()=>{
 for(const v of [0,false,{},[],url(''),url('YQ'),url('YR=='),url('YWJ='),url('===='),url('AA=A'),url('A==='),url('YQ==junk'),url('YQ==\n'),url('YQ--'),url('Y Q='),url('雪AAA'),' '+url('YQ=='),url('YQ==')+'#tail','data:image/png;charset=utf8;base64,YQ==','data:image/PNG;base64,YQ==','data:image/png;BASE64,YQ==','https://example.org/image.png']){
  assert.throws(()=>parse(v),e=>e.code==='IMAGE_INPUT_INVALID'&&e.message==='IMAGE_INPUT_INVALID'&&e.status===400,String(v));
 }
 for(const mime of ['image/svg+xml','image/gif','image/jpg','image/unknown'])assert.throws(()=>parse(url('YQ==',mime)),e=>e.code==='IMAGE_INPUT_UNSUPPORTED'&&e.status===400);
});
test('decoded exact 10MiB admitted; one byte over and encoded ceiling refuse without truncation',()=>{
 const exact=Buffer.alloc(MAX_IMAGE_BYTES,1).toString('base64');assert.equal(parse(url(exact)).data,exact);assert.equal(parse(url(exact)).byteLength,MAX_IMAGE_BYTES);
 const over=Buffer.alloc(MAX_IMAGE_BYTES+1,1).toString('base64');assert.throws(()=>parse(url(over)),e=>e.code==='IMAGE_INPUT_LIMIT'&&e.status===413);
 assert.throws(()=>parse(url('A'.repeat(exact.length+4))),e=>e.code==='IMAGE_INPUT_LIMIT'&&e.status===413);
});
