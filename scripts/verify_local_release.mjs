import path from 'node:path';
import {verifyLocalRelease} from './lib/local_release.mjs';
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help')process.stdout.write('verify_local_release.mjs --directory PATH [--expected-manifest-sha256 HASH]\nRead-only fresh-payload integrity check; no publisher authentication, repair or qualification.\n');
else {
  try {
    if(![2,4].includes(args.length)||args[0]!=='--directory'||!args[1]
      ||(args.length===4&&args[2]!=='--expected-manifest-sha256'))throw Object.assign(Error(),{code:'PACKAGE_ARGUMENT_INVALID'});
    process.stdout.write(JSON.stringify(verifyLocalRelease({directory:path.resolve(args[1]),expectedManifestSha256:args[3]}),null,2)+'\n');
  }catch(error){process.stderr.write((/^PACKAGE_[A-Z_]+$/.test(error.code??'')?error.code:'PACKAGE_INVALID')+'\n');process.exitCode=1;}
}
