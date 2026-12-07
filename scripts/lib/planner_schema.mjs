// Mechanical structure only. Schema success never certifies request fidelity.
export const plannerSchema = {
  type:'object',additionalProperties:false,required:['tasks','decomposition_confidence'],
  properties:{
    tasks:{type:'array',minItems:1,maxItems:3,items:{type:'object',additionalProperties:false,
      required:['id','description','complexity','reasoning_type','needs_web','depends_on'],
      properties:{id:{type:'integer',minimum:1,maximum:3},description:{type:'string'},
        complexity:{type:'integer',minimum:0,maximum:100},reasoning_type:{type:'string'},
        needs_web:{type:'boolean'},depends_on:{anyOf:[{type:'null'},
          {type:'array',items:{type:'integer',minimum:1,maximum:3},maxItems:2}]}}}},
    decomposition_confidence:{type:'number',minimum:0,maximum:1}
  }
};
// Equivalent fixed field shape via direct grammar; a separate compatibility arm.
// Numeric ranges are still subject to review; this is not semantic verification.
export const plannerGrammar = String.raw`root ::= "{" ws "\"tasks\"" ws ":" ws "[" ws task (ws "," ws task){0,2} ws "]" ws "," ws "\"decomposition_confidence\"" ws ":" ws number ws "}" ws
task ::= "{" ws "\"id\"" ws ":" ws id ws "," ws "\"description\"" ws ":" ws string ws "," ws "\"complexity\"" ws ":" ws complexity ws "," ws "\"reasoning_type\"" ws ":" ws string ws "," ws "\"needs_web\"" ws ":" ws boolean ws "," ws "\"depends_on\"" ws ":" ws dependency ws "}"
id ::= [1-3]
complexity ::= "100" | [1-9] [0-9]? | "0"
dependency ::= "null" | "[" ws (id (ws "," ws id)?)? ws "]"
boolean ::= "true" | "false"
number ::= "-"? ("0" | [1-9] [0-9]*) ("." [0-9]+)? ([eE] [+-]? [0-9]+)?
string ::= "\"" char* "\""
char ::= [^"\\\x00-\x1F] | "\\" (["\\/bfnrt] | "u" [0-9a-fA-F]{4})
ws ::= [ \t\n\r]*`;
