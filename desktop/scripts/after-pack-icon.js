const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function findRceditExe() {
  // 1. Look inside electron-builder's local winCodeSign cache (already downloaded on Windows)
  const localAppData = process.env.LOCALAPPDATA || '';
  const cacheBase = path.join(localAppData, 'electron-builder', 'Cache', 'winCodeSign');
  if (fs.existsSync(cacheBase)) {
    for (const entry of fs.readdirSync(cacheBase)) {
      const candidate = path.join(cacheBase, entry, 'rcedit-x64.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  // 2. Fallback to node_modules/rcedit if installed
  const nm = path.resolve(__dirname, '../node_modules/rcedit/bin/rcedit-x64.exe');
  if (fs.existsSync(nm)) return nm;
  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const rcedit = findRceditExe();
  const icoPath = path.resolve(__dirname, '../build/icon.ico');
  if (!rcedit || !fs.existsSync(icoPath)) {
    console.warn('[after-pack-icon] rcedit or icon.ico missing, skipping exe icon stamp');
    return;
  }

  const exeFiles = fs
    .readdirSync(context.appOutDir)
    .filter((f) => f.toLowerCase().endsWith('.exe'));

  for (const exe of exeFiles) {
    const exePath = path.join(context.appOutDir, exe);
    try {
      execFileSync(rcedit, [exePath, '--set-icon', icoPath], { stdio: 'inherit' });
      console.log(`[after-pack-icon] Embedded mobile icon into ${exe}`);
    } catch (err) {
      console.warn(`[after-pack-icon] Failed to stamp ${exe}:`, err.message);
    }
  }
};
