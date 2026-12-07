import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const registry=JSON.parse(fs.readFileSync(new URL('../backend/models.json',import.meta.url),'utf8'));
const worker=registry.tiers['3B'].id;
const base={description:'PUBLIC_FIXTURE',complexity:20,reasoning_type:'simple_qa',needs_web:false};
const cases=[
  ['simple text',{},true],['known extraction',{reasoning_type:'extraction',complexity:70},true],
  ['web lookup',{reasoning_type:'research_lookup',needs_web:true},true],
  ['missing difficulty',{complexity:null},false],['missing type',{reasoning_type:undefined},false],
  ['unknown web requirement',{needs_web:null},false],['missing web requirement',{needs_web:undefined},false],
  ['unknown type',{reasoning_type:'unknown'},false],['invented type',{reasoning_type:'invented'},false],
  ['forced reasoning',{reasoning_type:'complex_math'},false],['prediction',{reasoning_type:'prediction'},false],
  ['high difficulty',{complexity:90},false],['heavier preferred tier',{reasoning_type:'simple_code',complexity:60},false],
  ['different selected model',{selected_model:registry.tiers['7B'].id},false],
  ['cloud hint',{hub_hint:'cloud'},false],['invalid hint',{hub_hint:'invented'},false],
  ['image',{imageData:'data:image/png;base64,cHVibGlj'},false]
];
for(const [name,override,eligible] of cases)test(`local fallback policy: ${name}`,async()=>{
  const {localFallbackEligibility}=await import('../backend/fallbackPolicy.js');
  assert.equal(localFallbackEligibility({...base,...override},{registry,modelId:worker}).eligible,eligible);
});
test('fallback cannot silently change a configured model or ignore malformed policy values',async()=>{
  const {localFallbackEligibility}=await import('../backend/fallbackPolicy.js');
  for(const modelId of [undefined,'unregistered',registry.tiers['7B'].id])
    assert.equal(localFallbackEligibility(base,{registry,modelId}).eligible,false);
  for(const complexity of [NaN,Infinity,-1,101,'20'])
    assert.equal(localFallbackEligibility({...base,complexity},{registry,modelId:worker}).eligible,false);
  assert.equal(localFallbackEligibility({...base,selected_model:worker},{registry,modelId:worker}).eligible,true);
});
