import {quantityAliases,scoreQuantityLabel} from './sufficiency_score.mjs';
export const inputAliases={...quantityAliases,mass:['mass'],pressure:['pressure'],force:['force'],
  radius:['radius'],length:['length'],energy:['energy','energy_transferred'],hours:['hours','hours_worked','work_time'],
  start_time:['start_time','departure_time'],job_a_duration:['job_a_duration','duration_a','time_a'],
  count:['count','number_of_bolts','quantity','bolt_count'],solution_mass:['solution_mass','mass_of_solution','total_mass'],
  voltage:['voltage','potential_difference'],current:['current'],sensitivity:['sensitivity'],specificity:['specificity']};

export function scoreEnumeration(item,fixture) {
  const fail=status=>({passed:false,missingPassed:false,status});
  if(!item?.completed)return fail('incomplete');
  let value;try{value=JSON.parse(item.output);}catch{return fail('malformed');}
  if(!value||Array.isArray(value)||Object.keys(value).length!==1||!Array.isArray(value.required)
    ||!value.required.every(x=>x&&!Array.isArray(x)&&Object.keys(x).length===2
      &&typeof x.quantity==='string'&&typeof x.stated==='boolean'))return fail('malformed');
  const missing=value.required.filter(x=>!x.stated).map(x=>x.quantity);
  const missingScore=scoreQuantityLabel({completed:true,output:JSON.stringify({missing})},fixture);
  const seen=new Set();let enumerated=value.required.length===fixture.requiredGold.length;
  for(const entry of value.required){
    const candidates=fixture.requiredGold.filter(x=>inputAliases[x.quantity]?.includes(entry.quantity));
    if(candidates.length!==1||seen.has(candidates[0]?.quantity)||candidates[0]?.stated!==entry.stated)enumerated=false;
    else seen.add(candidates[0].quantity);
  }
  return {passed:missingScore.passed&&enumerated,missingPassed:missingScore.passed,
    status:missingScore.passed&&enumerated?'full_enumeration_pass':'wrong_or_unlisted_inputs',
    required:value.required,reportedMissing:missing,scope:'Fixed input enumeration and sufficiency labels, not numerical reasoning acceptance'};
}
