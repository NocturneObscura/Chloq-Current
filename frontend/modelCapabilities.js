const ram = n => Number.isFinite(n) ? (n/1024).toFixed(2)+' GiB' : 'unknown';

export function showModelCapabilities(target, report) {
  if (report?.scope !== 'advisory_snapshot' && report?.scope !== 'simulation') throw new Error('Report missing');
  const doc = target.ownerDocument;
  const item = (tag, value) => { const node=doc.createElement(tag); node.textContent=value; return node; };
  const group = doc.createDocumentFragment();
  const observed=report.observedAt ? new Date(report.observedAt) : null;
  const when=observed && Number.isFinite(observed.valueOf()) ? ' · '+observed.toLocaleTimeString() : '';
  group.append(item('p',(report.scope==='simulation'?'Simulation · ':'Live snapshot · ')+
    'Available RAM: '+ram(report.availableMb)+' · Reserved: '+ram(report.reservedMb)+when));
  group.append(item('p',report.largestEstimatedFit
    ? 'Largest listed cold-start memory fit: '+report.largestEstimatedFit
    : 'Largest listed cold-start memory fit: none established'));
  group.append(item('p',report.largestPassingSnapshot
    ? 'Largest installed tier meeting hardware and file checks: '+report.largestPassingSnapshot
    : 'No installed tier met the hardware and file checks'));
  const list=doc.createElement('ul');
  for (const row of report.rows) {
    const status=row.memoryFit===true?'fits':row.memoryFit===false?'does not fit':'fit unknown';
    list.append(item('li',[row.tier,row.name,row.quantization,ram(row.requiredMb)+' cold estimate',status,
      row.installed?'files present (integrity not checked)':'not installed',row.note,'Skills unmeasured'].filter(Boolean).join(' · ')));
  }
  group.append(list,item('p','What can it do? Not benchmarked by this check. Run CHLOQ doctor for runtime holds. This panel does not verify the executable identity, launch, model integrity, speed or answer quality.'));
  target.replaceChildren(group);
}
