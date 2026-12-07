import {installLocalRelease} from './lib/local_release.mjs';
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help')process.stdout.write('install_local_release.mjs --directory /absolute/verified-payload --expected-manifest-sha256 HASH --destination /absolute/new-directory\nCopies verified code into a new private directory. Keep data external. Stop and confirm native cleanup before switching generations. No automatic start, migration or cleanup.\n');
else {
 try{
  if(args.length!==6||args[0]!=='--directory'||args[2]!=='--expected-manifest-sha256'||args[4]!=='--destination')throw Object.assign(Error(),{code:'PACKAGE_ARGUMENT_INVALID'});
  process.stdout.write(JSON.stringify(installLocalRelease({directory:args[1],expectedManifestSha256:args[3],destinationDir:args[5]}))+'\n');
 }catch(error){process.stderr.write((/^PACKAGE_[A-Z_]+$/.test(error.code??'')?error.code:'PACKAGE_INSTALL_FAILED')+'\n');process.exitCode=1;}
}
