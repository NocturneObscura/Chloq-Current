import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const checks = Object.freeze([
  {id:'numeric-boundary',skill:'constraint-following',prompt:'Box A is 12 g, B is 13 g and C is 15 g. Select the lightest box strictly above 12 g. Output just the box letter.',expected:'B'},
  {id:'latest-approved-note',skill:'revision-following',prompt:'An old approved note says the collection point is West. A later approved replacement changes it to East. A newer unapproved suggestion says South. Output just the current approved collection point.',expected:'East'},
  {id:'formatting',skill:'structured-output',prompt:'Return only compact JSON with key "room" and string value "Kite".',expected:'{"room":"Kite"}'},
  {id:'closed-book-extraction',skill:'extraction',prompt:'Fictional record: door 672, locker 291, light 438. Output only the locker code.',expected:'291'}
]);
export function createProbe() {return checks.map(({id,skill,prompt})=>({id,skill,prompt}));}

export function gradeProbe(receipt) {
  if (!receipt || typeof receipt !== 'object' || !Array.isArray(receipt.runs) ||
      !/^[a-f0-9]{64}$/.test(receipt.modelSha256??'') ||
      !/^[a-f0-9]{64}$/.test(receipt.runtimeSha256??'') ||
      !Number.isSafeInteger(receipt.contextTokens) || receipt.contextTokens<=0 ||
      receipt.runs.length !== checks.length)
    throw new Error('Require model and runtime SHA-256, contextTokens and one result per fixture.');
  const indices=new Map(receipt.runs.map(run=>[run?.id,run]));
  const results=checks.map(({id,skill,expected})=>{
    const run=indices.get(id);
    if (!run || !['completed','timeout','blocked','failed'].includes(run.outcome) ||
        !Number.isFinite(run.wallMs) || run.wallMs<0 ||
        (run.outcome==='completed' && (typeof run.answer!=='string'||run.answer.length>4096)))
      throw new Error('Missing or malformed fixture result: '+id);
    return {id,skill,outcome:run.outcome,wallMs:run.wallMs,
      correct:run.outcome==='completed' && run.answer.trim()===expected};
  });
  return {scope:'caller-supplied diagnostic outcomes; identity and provenance not independently verified',
    modelSha256:receipt.modelSha256,runtimeSha256:receipt.runtimeSha256,contextTokens:receipt.contextTokens,
    correct:results.filter(row=>row.correct).length,total:results.length,results};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [command,file,...extra]=process.argv.slice(2);
  try {
    if(extra.length||!(command==='cases'&&!file||command==='grade'&&file))
      throw new Error('Use cases, or grade <receipt.json>. Run prompts using the qualified local path only.');
    const input=command==='cases'?null:readFileSync(file);
    if(input?.length>32768)throw new Error('Receipt exceeds 32 KiB.');
    console.log(JSON.stringify(command==='cases'?createProbe():gradeProbe(JSON.parse(input)),null,2));
  } catch(error) {console.error(error.message);process.exitCode=1;}
}
