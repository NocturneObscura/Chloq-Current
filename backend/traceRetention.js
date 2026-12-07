import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getModelStatus } from './modelRegistry.js';
const fields = ['schema_version','observed_at','task_id','hub','model','reasoning_type','complexity','web_augmented','duration_ms','success','error_class'];
export function purgeMetricTraces(file, { nowMs = Date.now(), retentionMs = 7 * 86400000 } = {}) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(retentionMs) || retentionMs <= 0) throw new Error('INVALID_RETENTION');
  if (!fs.existsSync(file)) return { removed:0,kept:0 };
  const stat=fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16*1024*1024) throw new Error('TRACE_STORE_REQUIRES_REVIEW');
  let removed=0;const rows=[];
  for(const line of fs.readFileSync(file,'utf8').split('\n').filter(Boolean)) {
    try {
      const row=JSON.parse(line), timestamp=Date.parse(row.observed_at);
      if(row.schema_version!==2 || !Number.isFinite(timestamp) || timestamp>nowMs || nowMs-timestamp>retentionMs) {removed++;continue;}
      // Existing rows are untrusted too: allowlisted field names alone cannot
      // prevent content from being smuggled into a nominal metrics field.
      const models=Object.values(getModelStatus().tiers).map(model=>model.id);
      const types=['general','simple_qa','formatting','extraction','summarization','research_lookup','reasoning','coding','complex_math','complex_coding','prediction','deep_comparison','complex_reasoning','unknown'];
      row.observed_at=new Date(timestamp).toISOString();
      row.task_id=Number.isInteger(row.task_id)&&row.task_id>=0&&row.task_id<=1000?row.task_id:null;
      row.hub=['local','cloud'].includes(row.hub)?row.hub:null;
      row.model=models.includes(row.model)?row.model:'unclassified';
      row.reasoning_type=types.includes(row.reasoning_type)?row.reasoning_type:'unknown';
      row.complexity=Number.isFinite(row.complexity)&&row.complexity>=0&&row.complexity<=100?row.complexity:null;
      row.duration_ms=Number.isFinite(row.duration_ms)&&row.duration_ms>=0?Math.round(row.duration_ms):null;
      row.web_augmented=row.web_augmented===true;
      row.success=row.success===true;
      row.error_class=row.error_class?'EXECUTION_FAILED':null;
      rows.push(Object.fromEntries(fields.filter(field=>Object.hasOwn(row,field)).map(field=>[field,row[field]])));
    } catch {removed++;}
  }
  const temporary=path.join(path.dirname(file),`.trace-purge-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary,rows.map(row=>JSON.stringify(row)+'\n').join(''),{mode:0o600,flag:'wx'});
    fs.renameSync(temporary,file);
  } finally {if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
  return {removed,kept:rows.length};
}
