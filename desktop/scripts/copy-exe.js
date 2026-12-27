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
  const mb = (fs.statSync(src).size / (1024 * 1024)).toFixed(1);
  try {
    fs.copyFileSync(src, dst);
    console.log(`[copy-exe] Copied ${name} (${mb} MB) -> desktop/${name}`);
  } catch (err) {
    if (err && (err.code === 'EBUSY' || err.code === 'EPERM')) {
      console.warn(
        `[copy-exe] Skipped overwriting locked file desktop/${name} (currently running). New build is ready at desktop/release/${name} (${mb} MB).`
      );
    } else {
      throw err;
    }
  }
}
