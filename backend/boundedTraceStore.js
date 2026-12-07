import fs from 'node:fs';

export const metricTraceLimitBytes=16*1024*1024;

// Single-server append bound; this is not a cross-process atomic log service.
// Overflow stops telemetry writes without deleting old records or failing a task.
export function appendBoundedMetricTrace(file,record) {
  if(typeof record!=='string')throw new Error('TRACE_RECORD_LIMIT');
  const bytes=Buffer.byteLength(record,'utf8');
  if(bytes<1||bytes>2048)throw new Error('TRACE_RECORD_LIMIT');
  const flags=fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_APPEND
    |fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK;
  const descriptor=fs.openSync(file,flags,0o600);
  try {
    const stat=fs.fstatSync(descriptor);
    if(!stat.isFile()||stat.nlink!==1)throw new Error('TRACE_STORE_REQUIRES_REVIEW');
    if(stat.size+bytes>metricTraceLimitBytes)throw new Error('TRACE_STORE_SIZE_LIMIT');
    fs.appendFileSync(descriptor,record,{encoding:'utf8'});
  } finally {fs.closeSync(descriptor);}
}
