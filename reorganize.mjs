// Part 3 reorganization: uses readFileSync + writeFileSync (not copyFileSync)
import fs from 'fs';
import path from 'path';

const base = process.cwd();

// Frontend files (from public/)
const frontendFiles = ['app.js', 'index.html', 'style.css'];
for (const f of frontendFiles) {
  const src = path.join(base, 'public', f);
  const dst = path.join(base, 'frontend', f);
  try {
    const content = fs.readFileSync(src);
    fs.writeFileSync(dst, content);
    console.log(`OK: public/${f} -> frontend/${f} (${content.length} bytes)`);
  } catch (e) {
    console.log(`FAIL: ${f}: ${e.message}`);
  }
}

// Backend files
const backendFiles = [
  'server.js', 'taskDecomposer.js', 'routingAlgorithm.js',
  'hardwareVector.js', 'headroomReserve.js', 'decompositionValidator.js',
  'parallelPlanner.js', 'executionOrchestrator.js', 'complexityAdjuster.js',
  'webSearch.js', 'config.json', 'config.js', 'keyStore.js',
  'streamingHandler.js'
];
for (const f of backendFiles) {
  const src = path.join(base, f);
  const dst = path.join(base, 'backend', f);
  try {
    const content = fs.readFileSync(src);
    fs.writeFileSync(dst, content);
    console.log(`OK: ${f} -> backend/${f} (${content.length} bytes)`);
  } catch (e) {
    console.log(`FAIL: ${f}: ${e.message}`);
  }
}

// Verify
console.log('\n=== VERIFICATION ===');
console.log('frontend/:', fs.readdirSync(path.join(base, 'frontend')).filter(f => !f.startsWith('_')));
console.log('backend/:', fs.readdirSync(path.join(base, 'backend')).filter(f => !f.startsWith('_')));

// Clean up test files
try { fs.unlinkSync(path.join(base, 'frontend', '_test.js')); } catch {}
try { fs.unlinkSync(path.join(base, 'backend', '_test.js')); } catch {}
