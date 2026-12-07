// Inspect option names, including --option=value forms, without retaining values.
export function runtimeLoggingIsPrivate(args) {
  if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) return false;
  // Reject ambiguous duplicates even when the exact disabling flag is present.
  if (args.some(arg => arg.startsWith('--log-disable='))) return false;
  const options = args.map(arg => String(arg).split('=', 1)[0]);
  return args.includes('--log-disable') && !options.some(option =>
    ['--log-file', '--log-prompts-dir', '--slot-save-path'].includes(option));
}
