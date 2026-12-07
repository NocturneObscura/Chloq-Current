// Trusted native decoding contracts, not confidence calibration or semantic proof.
export const PLANNER_REASONING_TYPES=Object.freeze(['summarization','formatting','extraction',
 'simple_qa','translation','simple_code','list_generation','research_lookup','prediction','live_data',
 'complex_math','complex_coding','creative_long','deep_comparison','complex_reasoning','reasoning','general']);
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const id={type:'integer',minimum:1,maximum:5};
const planner=freeze({type:'object',additionalProperties:false,required:['tasks'],properties:{
 tasks:{type:'array',minItems:1,maxItems:5,items:{type:'object',additionalProperties:false,
  required:['id','description','complexity','reasoning_type','needs_web','depends_on'],properties:{
   id,description:{type:'string',minLength:1},complexity:{type:'number',minimum:0,maximum:100},
   reasoning_type:{type:'string',enum:[...PLANNER_REASONING_TYPES]},needs_web:{type:'boolean'},
   depends_on:{anyOf:[{type:'null'},{type:'array',maxItems:5,items:id}]},
   hub_hint:{type:'string',enum:['local','cloud']}
  }}},
 decomposition_confidence:{type:'number',minimum:0,maximum:1}
}});
const validator=freeze({type:'object',additionalProperties:false,required:['valid','confidence','issues'],properties:{
 valid:{type:'boolean'},confidence:{type:'number',minimum:0,maximum:1},issues:{type:'array',items:{type:'string'}}
}});
const formats=freeze({planner:{type:'json_object',schema:planner},validator:{type:'json_object',schema:validator},object:{type:'json_object'}});
export function nativeJsonResponseFormat(mode){
 if(!mode)return undefined;
 if(mode===true)return formats.object;
 if(mode==='planner'||mode==='validator')return formats[mode];
 throw Object.assign(new Error('INVALID_NATIVE_JSON_MODE'),{code:'INVALID_NATIVE_JSON_MODE'});
}
