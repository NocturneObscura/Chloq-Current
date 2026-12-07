export function requestedRuntimeProfile(env = process.env) {
  const study = env.CHLOQ_REASONING_STUDY ?? '0';
  if (!['0','1'].includes(study)) throw new Error('Invalid reasoning study profile');
  if (study === '1') {
    const context = env.CHLOQ_STUDY_CONTEXT ?? '1024';
    if (!['1024','2048'].includes(context) || (env.CHLOQ_LOW_MEMORY_PROFILE ?? '0') !== '0'
      || (env.CHLOQ_EXPERIMENTAL_LOW_CPU ?? '0') !== '0' || (env.CHLOQ_EXPERIMENTAL_K_CACHE ?? 'f16') !== 'f16')
      throw new Error('Invalid reasoning study profile');
    return { experimental:true, study:true, context, batch:'128', ubatch:'64', k:'f16', v:'f16',
      threads:'2', threadsBatch:'2', poll:'0', pollBatch:'0' };
  }
  const low = env.CHLOQ_LOW_MEMORY_PROFILE ?? '0';
  const k = env.CHLOQ_EXPERIMENTAL_K_CACHE ?? 'f16';
  const thermal = env.CHLOQ_EXPERIMENTAL_LOW_CPU ?? '0';
  if (!['0','1'].includes(thermal) || (thermal === '1' && low !== '1'))
    throw new Error('Invalid experimental low-CPU profile');
  if (!['0', '1'].includes(low) || !['f16', 'q8_0'].includes(k) || (k === 'q8_0' && low !== '1'))
    throw new Error('Invalid experimental runtime profile');
  return { experimental: low === '1', context: low === '1' ? '1024' : '4096',
    batch: low === '1' ? '128' : '2048', ubatch: low === '1' ? '64' : '512', k, v: 'f16',
    ...(thermal === '1' ? { threads:'2', threadsBatch:'2', poll:'0', pollBatch:'0' } : {}) };
}

export function runtimeProfileMatches(args, profile) {
  if (!Array.isArray(args)) return false;
  // Canonical flags must not be overridden by later aliases or equals forms.
  if(args.some(arg=>typeof arg==='string'&&(/^-t(?:b)?(?:\d|$)/.test(arg)||/^--threads(?:-batch)?=/.test(arg))))return false;
  // A reduced-CPU runtime must not masquerade as the ordinary six-thread profile.
  if (!profile.threads &&
    (args.filter(arg=>arg==='--threads').length !== 1 || args[args.indexOf('--threads')+1] !== '6')) return false;
  return Object.entries({ '--ctx-size': profile.context, '--batch-size': profile.batch,
    '--ubatch-size': profile.ubatch, '--cache-type-k': profile.k, '--cache-type-v': profile.v,
    ...(profile.threads ? {'--threads':profile.threads,'--threads-batch':profile.threadsBatch,
      '--poll':profile.poll,'--poll-batch':profile.pollBatch} : {}) })
    .every(([flag, value]) => args.filter(arg => arg === flag).length === 1 && args[args.indexOf(flag) + 1] === value);
}
