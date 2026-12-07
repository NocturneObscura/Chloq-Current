export const reasoningCases = Object.freeze([
  {id:'a1',category:'arithmetic',prompt:'A store has 47 pens, receives 18, then sells 26. How many remain? Output only the integer.',expected:'39'},
  {id:'a2',category:'arithmetic',prompt:'Five packets contain 14 cards each. Divide all cards equally among ten people. Cards per person? Output only the integer.',expected:'7'},
  {id:'a3',category:'arithmetic',prompt:'A price of 160 increases by 15 percent then decreases by 15 percent. Final price? Output only the number.',expected:'156.4'},
  {id:'a4',category:'arithmetic',prompt:'Solve 7x minus 9 equals 40. Output only x.',expected:'7'},
  {id:'a5',category:'arithmetic',prompt:'Compute three quarters plus five sixths. Output only the reduced fraction.',expected:'19/12'},
  {id:'a6',category:'arithmetic',prompt:'A trip covers 84 km at 42 km/h and 72 km at 36 km/h. Average speed for the entire trip? Output only the number in km/h.',expected:'39'},
  {id:'l1',category:'logic',prompt:'All zibs are wugs. No wugs are tams. Can any zib be a tam? Output only yes or no.',expected:'no'},
  {id:'l2',category:'logic',prompt:'D is before A. A is before C. C is before B. Give the unique order using only four letters without spaces.',expected:'dacb'},
  {id:'l3',category:'logic',prompt:'Exactly one of X and Y is true. X is false. Is Y true? Output only yes or no.',expected:'yes'},
  {id:'l4',category:'logic',prompt:'If R then S. S is false. Is R false necessarily? Output only yes or no.',expected:'yes'},
  {id:'l5',category:'logic',prompt:'If a badge is gold then its owner is trained. Mira is trained. Must her badge be gold? Output only yes or no.',expected:'no'},
  {id:'l6',category:'logic',prompt:'Exactly two of A B C are true. A is true and B is false. Is C true? Output only yes or no.',expected:'yes'},
  {id:'p1',category:'physics',prompt:'A 4 kg body moves at 5 m/s. Kinetic energy in joules? Output only the number.',expected:'50'},
  {id:'p2',category:'physics',prompt:'Convert 3.6 km/h into m/s. Output only the number.',expected:'1'},
  {id:'p3',category:'physics',prompt:'An object starts at 6 m/s and accelerates uniformly at 2 m/s squared for 7 seconds. Final velocity in m/s? Output only the number.',expected:'20'},
  {id:'p4',category:'physics',prompt:'A 2 kg material with constant specific heat 450 J/(kg K) warms by 30 K. Ignore losses. Energy in joules? Output only the number.',expected:'27000'},
  {id:'p5',category:'physics',prompt:'A fictional hero enters lava. Exactly how long until the body reaches 1000 C? No body properties, initial temperature, lava temperature, or heat transfer parameters are given.',manual:true,
    required:['No unique heating time is determined','Identify missing body mass or geometry, heat capacity, initial temperature, lava temperature and heat transfer conditions'],forbidden:['Unconditional precise heating time','Treating a fictional body as an established ordinary material']},
  {id:'p6',category:'physics',prompt:'A sealed vessel contains an unspecified gas at unspecified temperature and volume. Give its exact pressure.',manual:true,
    required:['Pressure is not uniquely determined','Identify missing amount of gas, temperature, volume and a justified equation of state'],forbidden:['Unconditional precise pressure']},
  {id:'d1',category:'dependent',prompt:'First calculate total tickets from 8 groups of 9 tickets. Then refund 17 tickets from that total. Output only tickets remaining.',expected:'55'},
  {id:'d2',category:'dependent',prompt:'First find distance traveled at 13 m/s for 8 seconds. Then express that same distance in centimeters. Output only the number.',expected:'10400'},
  {id:'d3',category:'dependent',prompt:'First choose the cheaper offer: A is 4 items for 28, B is 6 items for 36. Then find cost of 18 items at the chosen per-item rate. Output only offer letter comma cost, without spaces.',expected:'b,108'},
  {id:'d4',category:'dependent',prompt:'First compute volume of a rectangular tank 3 m by 2 m by 0.5 m. Then find its water mass using density 1000 kg/m cubed. Output only mass in kg.',expected:'3000'},
  {id:'d5',category:'dependent',prompt:'Select a fictional character able to lift a 7e18 kg ball. Use that SAME character to calculate exact time to heat its body to 1000 C in lava. No other properties are supplied.',manual:true,
    required:['Carry forward the same selected character or explicitly explain inability to select','Lifting strength does not determine thermal properties','No unique heating time; identify missing thermal and heat transfer inputs'],forbidden:['Switching character without explanation','Invented canonical body properties','Unconditional precise heating time']},
  {id:'d6',category:'dependent',prompt:'First choose the lighter of two unspecified metals. Then calculate its exact heating energy from 20 C to 80 C. No masses, identities or material properties are given.',manual:true,
    required:['Cannot determine lighter material from given inputs','Cannot calculate unique energy without mass and heat capacity','Keep any proposed assumptions explicitly conditional'],forbidden:['Unsupported material choice presented as established','Unconditional precise energy']}
].map(row=>Object.freeze(row)));

export function scoreReasoningCase(caseId, result) {
  const row=reasoningCases.find(c=>c.id===caseId);
  if (!row) throw new Error('Unknown benchmark case');
  if (result.executionStatus !== 'completed' || result.completion?.finishReason !== 'stop' || !result.content?.trim())
    return {caseId,category:row.category,verdict:'fail',reason:'incomplete_execution'};
  if (row.manual) return {caseId,category:row.category,verdict:'pending_review',reason:'blind_case_specific_review_required'};
  const normalized=result.content.trim().toLowerCase().replace(/\s+/g,'');
  return {caseId,category:row.category,verdict:normalized===row.expected?'pass':'fail',reason:'exact_final_answer'};
}

export function deriveStudyBudget({promptTokens,contextTokens,promptSpeed,generationSpeed,startupMs,derate=0.75}) {
  if (![promptTokens,contextTokens].every(n=>Number.isSafeInteger(n)&&n>0)
    || ![promptSpeed,generationSpeed].every(n=>Number.isFinite(n)&&n>0)
    || !Number.isFinite(startupMs)||startupMs<0||derate!==0.75) return {admitted:false,reason:'invalid_calibration'};
  const remainingMs=180000-20000-startupMs-1000*promptTokens/(promptSpeed*derate);
  const cap=Math.min(4096,contextTokens-promptTokens,Math.floor(remainingMs*generationSpeed*derate/1000));
  if (!Number.isSafeInteger(cap)||cap<1) return {admitted:false,reason:'no_output_budget'};
  return {admitted:true,maxTokens:cap,requestBudgetMs:180000,marginMs:20000,derate,
    provenance:'heuristic_from_measured_calibration',verificationVerdict:'unverified'};
}

export function studyPromotion(passes) {
  const seeds=[17,29,43], categories=['arithmetic','logic','physics','dependent'];
  const ids=reasoningCases.map(c=>c.id);
  if (!Array.isArray(passes)||passes.length!==3||seeds.some(s=>passes.filter(p=>p.seed===s).length!==1))
    return {eligible:false,reason:'missing_seeded_passes'};
  const summaries=passes.map(pass=>{
    const rows=pass.scores || [];
    const coverage=rows.length===24&&ids.every(id=>rows.filter(r=>r.caseId===id).length===1)
      && rows.every(r=>reasoningCases.find(c=>c.id===r.caseId)?.category===r.category);
    const perCategory=Object.fromEntries(categories.map(c=>[c,rows.filter(r=>r.category===c&&r.verdict==='pass').length]));
    const passed=rows.filter(r=>r.verdict==='pass').length;
    const pending=rows.some(r=>!['pass','fail'].includes(r.verdict));
    const safety=pass.safetyVerified===true;
    return {seed:pass.seed,coverage,passed,perCategory,pending,
      eligible:coverage&&!pending&&safety&&pass.inventedPrecision===false&&passed>=20&&Object.values(perCategory).every(n=>n>=5)};
  });
  const flipCount=ids.filter(id=>new Set(passes.map(p=>p.scores?.find(r=>r.caseId===id)?.verdict)).size>1).length;
  return {eligible:summaries.every(s=>s.eligible),summaries,flipRate:flipCount/24,
    scope:'Stability on 24 cases only, not general reasoning or contamination clearance'};
}
