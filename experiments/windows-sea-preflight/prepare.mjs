import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

if (process.platform !== 'linux' || process.arch !== 'x64' || process.version !== 'v24.22.3' ||
    process.argv.length !== 4 || !process.argv.slice(2).every(path.isAbsolute)) {
  throw Error('Use Linux x64 Node v24.22.3 with absolute paths to the verified preview payload and official Node LICENSE');
}
const [, , payload, notice] = process.argv;
const bootstrap = fileURLToPath(new URL('./bootstrap.cjs', import.meta.url));
const control = spawnSync(process.execPath, [bootstrap, '--linux-build-control', payload, notice], {stdio:'inherit'});
if (control.status !== 0) throw Error('Pinned payload or notice verification failed');
const manifest = path.join(payload, 'release-manifest.json');
const files = JSON.parse(readFileSync(manifest, 'utf8')).files;
const assets = {'node-notices':notice, 'payload/release-manifest.json':manifest};
for (const file of files) assets['payload/' + file.path] = path.join(payload, file.path);
writeFileSync('sea-config.json', JSON.stringify({
  main: bootstrap, output: 'chloq-preflight.blob', disableExperimentalSEAWarning: true,
  useCodeCache: false, useSnapshot: false, execArgvExtension: 'none', assets
}), {flag:'wx', mode:0o600});
const result = spawnSync(process.execPath, ['--experimental-sea-config','sea-config.json'], {stdio:'inherit'});
if (result.status !== 0) throw Error('Node SEA preflight blob generation failed');
