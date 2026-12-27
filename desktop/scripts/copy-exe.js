const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const releaseDir = path.join(root, 'release');

if (!fs.existsSync(releaseDir)) {
  console.error('[copy-exe] release/ directory not found');
  process.exit(1);
}

const exes = fs
  .readdirSync(releaseDir)
  .filter((name) => name.toLowerCase().endsWith('.exe'));

if (exes.length === 0) {
  console.error('[copy-exe] No .exe files found in release/');
  process.exit(1);
}

for (const name of exes) {
  const src = path.join(releaseDir, name);
  const dst = path.join(root, name);
  fs.copyFileSync(src, dst);
  const mb = (fs.statSync(dst).size / (1024 * 1024)).toFixed(1);
  console.log(`[copy-exe] Copied ${name} (${mb} MB) -> desktop/${name}`);
}
