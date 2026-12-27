import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { app, shell } from 'electron';

export const APP_REPO_OWNER = 'guresu-kakaka';
export const APP_REPO_NAME = 'mymusic';

export type PcRuntimeMode = 'portable' | 'installed';

export interface PcUpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseTitle: string;
  releaseNotes: string;
  downloadUrl: string;
  portableUrl?: string;
  setupUrl?: string;
  runtimeMode: PcRuntimeMode;
  isDirectExe: boolean;
}

export interface PcUpdateDownloadProgress {
  bytesWritten: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  usingMirror: boolean;
  mirrorLabel: string;
}

let activeDownloadController: AbortController | null = null;
let downloadCancelledByUser = false;

export function getPcRuntimeMode(): PcRuntimeMode {
  return process.env.PORTABLE_EXECUTABLE_FILE ? 'portable' : 'installed';
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^(?:pc-)?v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = b.replace(/^(?:pc-)?v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

async function fetchWithTimeout(url: string, timeoutMs = 9_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'OnkyoUnit01-PC-Updater/1.1',
        Accept: 'application/vnd.github+json, application/json, text/plain, */*',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export function getCurrentPcVersion(): string {
  return app.getVersion() || '1.0.0';
}

function buildDirectAssetUrls(latestVersion: string): { setupUrl: string; portableUrl: string } {
  const cleanVer = latestVersion.replace(/^(?:pc-)?v/i, '');
  const base = `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases/download/pc-v${cleanVer}`;
  return {
    setupUrl: `${base}/OnkyoUnit01-PC-${cleanVer}-Setup.exe`,
    portableUrl: `${base}/OnkyoUnit01-PC-${cleanVer}-Portable.exe`,
  };
}

function extractChangelogForPcVersion(markdown: string, version: string): string {
  const cleanVer = version.replace(/^(?:pc-)?v/i, '');
  const escaped = cleanVer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `#{2,3}\\s*[\`\\[]?pc-v${escaped}[^\\n]*\\n([\\s\\S]*?)(?=\\n#{2,3}\\s|\\n---|$)`,
    'i'
  );
  const m = markdown.match(re);
  if (m && m[1]?.trim()) {
    return m[1].trim();
  }
  return '包含功能升级、图标与体验优化，点击下方按钮即可直接在软件内下载并完成更新。';
}

export async function checkForPcUpdate(): Promise<PcUpdateCheckResult> {
  const currentVersion = getCurrentPcVersion();
  const runtimeMode = getPcRuntimeMode();

  let matchedRelease: {
    tag_name?: string;
    name?: string;
    body?: string;
    draft?: boolean;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  } | null = null;

  // 1. Primary: GitHub Releases API (pc-v* channel)
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases?per_page=20`,
      8_000
    );
    if (res.ok) {
      const list = (await res.json()) as Array<{
        tag_name?: string;
        name?: string;
        body?: string;
        draft?: boolean;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      }>;
      if (Array.isArray(list)) {
        matchedRelease =
          list.find((r) => !r.draft && /^pc-v\d/i.test(r.tag_name || '')) ?? null;
      }
    }
  } catch {
    // Fall through to mirror check
  }

  if (matchedRelease) {
    const tagName = matchedRelease.tag_name || `pc-v${currentVersion}`;
    const latestVersion = tagName.replace(/^pc-v/i, '').replace(/^v/i, '');
    const assets = matchedRelease.assets || [];
    const fallbackAssets = buildDirectAssetUrls(latestVersion);
    const setupUrl =
      assets.find((a) => /setup.*\.exe$/i.test(a.name || ''))?.browser_download_url ||
      fallbackAssets.setupUrl;
    const portableUrl =
      assets.find((a) => /portable.*\.exe$/i.test(a.name || ''))?.browser_download_url ||
      fallbackAssets.portableUrl;

    const preferredUrl = runtimeMode === 'portable' ? portableUrl : setupUrl;

    return {
      hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
      currentVersion,
      latestVersion,
      tagName,
      releaseTitle: matchedRelease.name || `音響再生装置 〇一 PC ${tagName}`,
      releaseNotes:
        (matchedRelease.body || '').trim() ||
        '包含功能升级与体验优化，可在软件内直接下载并自动更新。',
      downloadUrl: preferredUrl,
      portableUrl,
      setupUrl,
      runtimeMode,
      isDirectExe: true,
    };
  }

  // 2. Mainland-friendly mirror fallback: read desktop/package.json + CHANGELOG.md directly
  const rawBaseMirrors = [
    `https://gh-proxy.org/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
    `https://ghfast.top/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
    `https://gh-proxy.com/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
    `https://ghproxy.net/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
    `https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
  ];

  for (const base of rawBaseMirrors) {
    try {
      const res = await fetchWithTimeout(`${base}/desktop/package.json`, 8_000);
      if (!res.ok) continue;
      const pkg = (await res.json()) as { version?: string };
      const latestVersion = (pkg.version || currentVersion).replace(/^(?:pc-)?v/i, '');
      const { setupUrl, portableUrl } = buildDirectAssetUrls(latestVersion);
      const preferredUrl = runtimeMode === 'portable' ? portableUrl : setupUrl;

      let releaseNotes = '包含功能升级与体验优化，点击下方按钮即可在软件内直接下载并更新。';
      try {
        const clRes = await fetchWithTimeout(`${base}/CHANGELOG.md`, 6_000);
        if (clRes.ok) {
          const md = await clRes.text();
          releaseNotes = extractChangelogForPcVersion(md, latestVersion);
        }
      } catch {
        // optional release notes fetch
      }

      return {
        hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
        currentVersion,
        latestVersion,
        tagName: `pc-v${latestVersion}`,
        releaseTitle: `音響再生装置 〇一 PC v${latestVersion}`,
        releaseNotes,
        downloadUrl: preferredUrl,
        portableUrl,
        setupUrl,
        runtimeMode,
        isDirectExe: true,
      };
    } catch {
      // try next mirror
    }
  }

  throw new Error('暂时无法连接更新服务器，请检查网络连接后在软件内重试');
}

export function cancelPcUpdateDownload(): void {
  downloadCancelledByUser = true;
  if (activeDownloadController) {
    try {
      activeDownloadController.abort();
    } catch {
      // ignore
    }
    activeDownloadController = null;
  }
}

export async function downloadPcUpdateExe(
  downloadUrl: string,
  latestVersion: string,
  onProgress: (p: PcUpdateDownloadProgress) => void
): Promise<string> {
  downloadCancelledByUser = false;
  const dir = path.join(os.tmpdir(), 'onkyo-pc-updates');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const cleanFileName =
    path.basename(downloadUrl.split('?')[0]) || `OnkyoUnit01-PC-${latestVersion}.exe`;
  const destPath = path.join(dir, cleanFileName);

  const candidates: Array<{ url: string; usingMirror: boolean; mirrorLabel: string }> = [];
  if (/^https:\/\/github\.com\//i.test(downloadUrl)) {
    candidates.push(
      { url: `https://gh-proxy.org/${downloadUrl}`, usingMirror: true, mirrorLabel: '高速镜像线路 1' },
      { url: `https://ghfast.top/${downloadUrl}`, usingMirror: true, mirrorLabel: '高速镜像线路 2' },
      { url: `https://gh-proxy.com/${downloadUrl}`, usingMirror: true, mirrorLabel: '高速镜像线路 3' },
      { url: `https://ghproxy.net/${downloadUrl}`, usingMirror: true, mirrorLabel: '高速镜像线路 4' }
    );
  }
  candidates.push({ url: downloadUrl, usingMirror: false, mirrorLabel: '官方直连线路' });

  let lastErr: Error | null = null;

  for (const cand of candidates) {
    if (downloadCancelledByUser) {
      throw new Error('已取消下载更新');
    }

    const tmpPath = `${destPath}.part`;
    const controller = new AbortController();
    activeDownloadController = controller;
    let connectTimer: NodeJS.Timeout | null = setTimeout(() => controller.abort(), 16_000);

    try {
      onProgress({
        bytesWritten: 0,
        totalBytes: 0,
        percent: 0,
        speedBytesPerSec: 0,
        usingMirror: cand.usingMirror,
        mirrorLabel: cand.mirrorLabel,
      });

      const res = await fetch(cand.url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'OnkyoUnit01-PC-Updater/1.1' },
      });
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }

      if (!res.ok || !res.body) {
        lastErr = new Error(`${cand.mirrorLabel}返回 HTTP ${res.status}`);
        continue;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html') || ct.includes('application/json')) {
        lastErr = new Error(`${cand.mirrorLabel}未返回有效安装包`);
        continue;
      }

      const totalBytes = Number(res.headers.get('content-length') || 0);
      const ws = fs.createWriteStream(tmpPath);
      const reader = res.body.getReader();
      let bytesWritten = 0;
      let lastEmit = Date.now();
      let lastSpeedTime = Date.now();
      let lastSpeedBytes = 0;
      let speedBytesPerSec = 0;
      let checkedPeHeader = false;
      let invalidBinary = false;

      // Stall guard: abort if no chunk arrives for 25 seconds
      let stallTimer: NodeJS.Timeout | null = null;
      const resetStallTimer = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => controller.abort(), 25_000);
      };
      resetStallTimer();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetStallTimer();
          if (value && value.byteLength > 0) {
            const buf = Buffer.from(value);
            if (!checkedPeHeader && buf.length >= 2) {
              checkedPeHeader = true;
              // Windows PE executables must start with 'MZ' (0x4D 0x5A)
              if (buf[0] !== 0x4d || buf[1] !== 0x5a) {
                invalidBinary = true;
                controller.abort();
                break;
              }
            }
            ws.write(buf);
            bytesWritten += buf.byteLength;
            const now = Date.now();
            if (now - lastEmit >= 140) {
              const dt = Math.max(0.1, (now - lastSpeedTime) / 1000);
              if (dt >= 0.4) {
                speedBytesPerSec = Math.round((bytesWritten - lastSpeedBytes) / dt);
                lastSpeedTime = now;
                lastSpeedBytes = bytesWritten;
              }
              lastEmit = now;
              const percent =
                totalBytes > 0 ? Math.min(99, Math.round((bytesWritten / totalBytes) * 100)) : 0;
              onProgress({
                bytesWritten,
                totalBytes,
                percent,
                speedBytesPerSec,
                usingMirror: cand.usingMirror,
                mirrorLabel: cand.mirrorLabel,
              });
            }
          }
        }
      } finally {
        if (stallTimer) clearTimeout(stallTimer);
      }

      await new Promise<void>((resolve, reject) => {
        ws.on('finish', () => resolve());
        ws.on('error', reject);
        ws.end();
      });

      if (downloadCancelledByUser) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        throw new Error('已取消下载更新');
      }

      if (invalidBinary || bytesWritten < 5_000_000) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        lastErr = new Error(`${cand.mirrorLabel}文件校验未通过，正在切换线路`);
        continue;
      }

      if (fs.existsSync(destPath)) {
        try {
          fs.unlinkSync(destPath);
        } catch {
          // ignore
        }
      }
      fs.renameSync(tmpPath, destPath);
      activeDownloadController = null;
      onProgress({
        bytesWritten,
        totalBytes: totalBytes || bytesWritten,
        percent: 100,
        speedBytesPerSec,
        usingMirror: cand.usingMirror,
        mirrorLabel: cand.mirrorLabel,
      });
      return destPath;
    } catch (err) {
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      if (downloadCancelledByUser) {
        activeDownloadController = null;
        throw new Error('已取消下载更新');
      }
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  activeDownloadController = null;
  throw lastErr || new Error('所有更新线路均下载失败，请检查网络后在软件内重试');
}

function psSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Applies the downloaded update directly in-app and restarts into the new version:
 * - Portable mode: replaces the portable .exe in its folder and relaunches automatically.
 * - Installed mode: silently overwrites the existing installation via NSIS `/S /D=...`
 *   and relaunches automatically (falls back to local installer UI if elevation is required).
 */
export async function applyPcUpdateAndRestart(
  filePath: string,
  latestVersion: string
): Promise<void> {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('更新包文件不存在，请在软件内重新下载');
  }

  // In unpackaged dev mode, simply run the downloaded file locally
  if (!app.isPackaged || process.platform !== 'win32') {
    const errMsg = await shell.openPath(filePath);
    if (errMsg) {
      throw new Error(`无法启动更新包：${errMsg}`);
    }
    return;
  }

  const updateDir = path.join(os.tmpdir(), 'onkyo-pc-updates');
  if (!fs.existsSync(updateDir)) {
    fs.mkdirSync(updateDir, { recursive: true });
  }
  const scriptPath = path.join(updateDir, `apply-update-${Date.now()}.ps1`);
  const cleanVer = latestVersion.replace(/^(?:pc-)?v/i, '');
  const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
  const currentPid = process.pid;

  let psScript = '';

  if (portableExe && fs.existsSync(portableExe)) {
    const portableDir = path.dirname(portableExe);
    const currentBase = path.basename(portableExe);
    // Keep filename versioned if original was versioned (e.g. OnkyoUnit01-PC-1.0.0-Portable.exe),
    // otherwise overwrite user's custom filename in-place.
    const nextBase = /OnkyoUnit01-PC-[0-9.]+-Portable\.exe$/i.test(currentBase)
      ? `OnkyoUnit01-PC-${cleanVer}-Portable.exe`
      : currentBase;
    const targetExe = path.join(portableDir, nextBase);

    psScript = [
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `$appPid = ${currentPid}`,
      `$downloaded = ${psSingleQuote(filePath)}`,
      `$oldExe = ${psSingleQuote(portableExe)}`,
      `$targetExe = ${psSingleQuote(targetExe)}`,
      `for ($i = 0; $i -lt 50; $i++) {`,
      `  if (-not (Get-Process -Id $appPid -ErrorAction SilentlyContinue)) { break }`,
      `  Start-Sleep -Milliseconds 300`,
      `}`,
      `Start-Sleep -Milliseconds 800`,
      `$copied = $false`,
      `for ($r = 0; $r -lt 25; $r++) {`,
      `  try {`,
      `    Copy-Item -LiteralPath $downloaded -Destination $targetExe -Force -ErrorAction Stop`,
      `    $copied = $true`,
      `    break`,
      `  } catch {`,
      `    Start-Sleep -Milliseconds 400`,
      `  }`,
      `}`,
      `if ($copied) {`,
      `  if ($oldExe -ne $targetExe -and (Test-Path -LiteralPath $oldExe)) {`,
      `    Remove-Item -LiteralPath $oldExe -Force -ErrorAction SilentlyContinue`,
      `  }`,
      `  Remove-Item -LiteralPath $downloaded -Force -ErrorAction SilentlyContinue`,
      `  Start-Process -FilePath $targetExe`,
      `} else {`,
      `  Start-Process -FilePath $downloaded`,
      `}`,
      `Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue`,
    ].join('\r\n');
  } else {
    const appExe = process.execPath;
    const installDir = path.dirname(appExe);

    psScript = [
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `$appPid = ${currentPid}`,
      `$installer = ${psSingleQuote(filePath)}`,
      `$appExe = ${psSingleQuote(appExe)}`,
      `$installDir = ${psSingleQuote(installDir)}`,
      `for ($i = 0; $i -lt 50; $i++) {`,
      `  if (-not (Get-Process -Id $appPid -ErrorAction SilentlyContinue)) { break }`,
      `  Start-Sleep -Milliseconds 300`,
      `}`,
      `Start-Sleep -Milliseconds 600`,
      `$proc = Start-Process -FilePath $installer -ArgumentList @('/S', "/D=$installDir") -PassThru -Wait`,
      `if ($proc -and $proc.ExitCode -eq 0 -and (Test-Path -LiteralPath $appExe)) {`,
      `  Start-Sleep -Milliseconds 400`,
      `  Start-Process -FilePath $appExe`,
      `  Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue`,
      `} else {`,
      `  Start-Process -FilePath $installer`,
      `}`,
      `Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue`,
    ].join('\r\n');
  }

  // Write UTF-8 with BOM so Windows PowerShell 5.1 reads CJK paths (音響再生装置 〇一) accurately
  fs.writeFileSync(scriptPath, '\uFEFF' + psScript, 'utf8');

  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }
  );
  child.unref();

  // Give IPC a brief tick to resolve cleanly before quitting
  setTimeout(() => {
    app.quit();
  }, 180);
}
