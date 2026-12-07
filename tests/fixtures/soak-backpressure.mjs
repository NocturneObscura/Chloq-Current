import './soak-identity-unavailable.mjs';
// Only synthetic supervisor stdout; no credentials or request content.
process.stdout.write('X'.repeat(2*1024*1024));
