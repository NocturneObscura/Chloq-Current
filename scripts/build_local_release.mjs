import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildLocalRelease} from './lib/local_release.mjs';
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help')process.stdout.write('build_local_release.mjs --out /absolute/new-directory\nBuilds committed allowlisted software only; no model qualification or installation.\n');
else {
  try {
    if(args.length!==2||args[0]!=='--out')throw Object.assign(Error(),{code:'PACKAGE_ARGUMENT_INVALID'});
    const repositoryRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
    process.stdout.write(JSON.stringify(buildLocalRelease({repositoryRoot,outputDir:args[1]}),null,2)+'\n');
  }catch(error){process.stderr.write((/^PACKAGE_[A-Z_]+$/.test(error.code??'')?error.code:'PACKAGE_BUILD_FAILED')+'\n');process.exitCode=1;}
}
