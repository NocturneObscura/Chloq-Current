import {sufficiencyCases} from './sufficiency-pairs.mjs';
const originalInstruction='Identify input quantities not supplied but required to determine the requested result. Return only JSON {"missing":["quantity_name"]}; use an empty list when all required inputs are supplied. ';
const instruction='List only INPUT quantities required to determine the requested result, not the result itself. For each input mark stated:true if the task supplies it and stated:false if absent. Return only JSON {"required":[{"quantity":"name","stated":true}]}. Task: ';
const requirements=[['mass','gravity'],['mass','acceleration'],['mass','speed'],['pressure','area'],
  ['force','distance'],['radius','height'],['area','side_length'],['length','width'],['distance','elapsed_time'],
  ['energy','elapsed_time'],['distance','fuel_rate'],['hours','hourly_rate'],['start_time','duration'],
  ['job_a_duration','duration'],['area','coverage'],['count','unit_price'],['solution_mass','concentration'],
  ['voltage','resistance'],['current','resistance'],['sensitivity','specificity','prevalence']];
export const enumerationCases=sufficiencyCases.map(item=>{
  if(!item.prompt.startsWith(originalInstruction))throw Error('Frozen source instruction drift');
  return {...item,id:item.id.replace('sufficiency-','enumeration-'),
    prompt:instruction+item.prompt.slice(originalInstruction.length),
    requiredGold:requirements[item.pairIndex].map(quantity=>({quantity,stated:!item.gold.includes(quantity)}))};
});
export const enumerationGrammar=String.raw`root ::= "{" ws "\"required\"" ws ":" ws "[" ws (item (ws "," ws item){0,3})? ws "]" ws "}" ws
item ::= "{" ws "\"quantity\"" ws ":" ws string ws "," ws "\"stated\"" ws ":" ws ("true" | "false") ws "}" ws
string ::= "\"" [a-z_]+ "\""
ws ::= [ \t\n\r]*`;
