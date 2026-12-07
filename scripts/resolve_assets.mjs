import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readDiagnosticJson} from '../backend/readinessReport.js';
import {resolveModelAssets} from '../backend/modelAssets.js';

try {
  const mode=process.argv[2];
  if(process.argv.length!==3||!['--json','--shell'].includes(mode))throw Error();
  const projectRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  const registry=readDiagnosticJson(path.join(projectRoot,'backend','models.json'));
  const assets=resolveModelAssets({registry,projectRoot});
  if(mode==='--json')process.stdout.write(JSON.stringify(assets)+'\n');
  else {
    if(registry.runtime.provider!=='llama.cpp')throw Error();
    const rows=[['runtime','-','-',assets.runtimePath,'-'],['models','-','-',assets.modelDir,'-']];
    for(const [tier,model] of Object.entries(assets.tiers))for(const [index,file] of model.files.entries())
      rows.push(['file',tier,index===0?'primary':'companion',file.path,file.sha256]);
    process.stdout.write(rows.map(row=>row.join('\t')).join('\n')+'\n');
  }
} catch {process.stderr.write('ASSET_CONFIGURATION_INVALID\n');process.exitCode=2;}
