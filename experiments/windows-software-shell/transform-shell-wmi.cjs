const {createHash}=require('node:crypto');
const originalHash='bbe664901a4e2adec584547c67a87662766194d51c3e76472b2cedc513153cef';
const digest=b=>createHash('sha256').update(b).digest('hex');
function instrumentPrivateWindowsWmi(original) {
  if(!Buffer.isBuffer(original)||digest(original)!==originalHash)throw Error('WINDOWS_SHELL_WMI_SOURCE_MISMATCH');
  const anchor="  if (platform === 'win32') {\n    const [tempRaw, batteryRaw, statusRaw] = await Promise.all([";
  const text=original.toString('utf8');
  if(text.split(anchor).length!==2)throw Error('WINDOWS_SHELL_WMI_ANCHOR_MISMATCH');
  return Buffer.from(text.replace(anchor,()=>`  if (platform === 'win32') {
    // The explicitly opted-in software-only shell must not start optional WMI
    // subprocesses. Preserve the native unavailable reading path.
    const [tempRaw, batteryRaw, statusRaw] =
      process.env.CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL === '1' ? [null, null, null] : await Promise.all([`));
}
module.exports={instrumentPrivateWindowsWmi,digest,originalHash};
if(require.main===module){
  const fs=require('node:fs');
  const [source,target]=process.argv.slice(2);
  if(!source||!target)throw Error('usage: node transform-shell-wmi.cjs SOURCE TARGET');
  fs.writeFileSync(target,instrumentPrivateWindowsWmi(fs.readFileSync(source)),{flag:'wx'});
}
