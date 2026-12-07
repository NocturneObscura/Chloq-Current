// Physical headroom alone does not detect an exhausted private cgroup.
// Stop an affected experiment before persistent anonymous pressure reaches OOM.
export function trialPressureRisk(sample,capMiB) {
  if(!sample||!Number.isFinite(capMiB)||capMiB<=0)return 'cgroup safety observation unavailable';
  if((sample.events?.oom??0)>0||(sample.events?.oom_kill??0)>0)
    return 'cgroup memory exhaustion';
  const anon=sample.memory?.anon,full=sample.pressure?.full?.avg10Percent;
  const mandatory=[anon,full,sample.swapBytes,sample.events?.oom,sample.events?.oom_kill];
  if(!mandatory.every(value=>Number.isFinite(value)&&value>=0)||full>100)
    return 'cgroup safety observation unavailable';
  if(sample.swapBytes>0)return 'cgroup swap isolation violation';
  if(Number.isFinite(anon)&&Number.isFinite(full)
    &&anon>=capMiB*1024*1024*.90&&full>=20)return 'cgroup anonymous-memory pressure';
  return null;
}

export function trialRuntimeSafety(stderr,{code=0}={}) {
  if(/Finished with result: oom-kill/.test(stderr??''))return 'cgroup memory exhaustion';
  if([132,134,135,136,139].includes(code)||/status=\d+\/(?:SEGV|ABRT|ILL|BUS|FPE)|dumped core/i.test(stderr??''))
    return 'runtime crash';
  if(code!==0)return 'runtime execution failure';
  return null;
}
