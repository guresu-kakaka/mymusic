import fs from 'fs';
import os from 'os';
import path from 'path';
import { app, shell } from 'electron';

export const APP_REPO_OWNER = 'guresu-kakaka';
export const APP_REPO_NAME = 'mymusic';

export interface PcUpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseTitle: string;
  releaseNotes: string;
  downloadUrl: string;
  portableUrl?: string;
  releasePageUrl: string;
  isDirectExe: boolean;
}

export interface PcUpdateDownloadProgress {
  bytesWritten: number;
  totalBytes: number;
  percent: number;
  usingMirror: boolean;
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

async function fetchWithTimeout(url: string, timeoutMs = 10_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'OnkyoUnit01-PC-Updater/1.0',
        Accept: 'application/vnd.github+json, application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export function getCurrentPcVersion(): string {
  return app.getVersion() || '1.0.0';
}

export async function checkForPcUpdate(): Promise<PcUpdateCheckResult> {
  const currentVersion = getCurrentPcVersion();
  const releasesPage = `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases`;

  const apiUrls = [
    `https://api.github.com/repos/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases?per_page=20`,
  ];

  let matchedRelease: {
    tag_name?: string;
    name?: string;
    body?: string;
    html_url?: string;
    draft?: boolean;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  } | null = null;

  for (const apiUrl of apiUrls) {
    try {
      const res = await fetchWithTimeout(apiUrl, 12_000);
      if (!res.ok) continue;
      const list = (await res.json()) as Array<{
        tag_name?: string;
        name?: string;
        body?: string;
        html_url?: string;
        draft?: boolean;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      }>;
      if (Array.isArray(list)) {
        matchedRelease =
          list.find((r) => !r.draft && /^pc-v\d/i.test(r.tag_name || '')) ?? null;
        if (matchedRelease) break;
      }
    } catch {
      // try fallback
    }
  }

  // Fallback: check desktop/package.json on main branch via raw/mirror if API rate-limited
  if (!matchedRelease) {
    const rawUrls = [
      `https://ghfast.top/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main/desktop/package.json`,
      `https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main/desktop/package.json`,
    ];
    for (const rawUrl of rawUrls) {
      try {
        const res = await fetchWithTimeout(rawUrl, 9000);
        if (!res.ok) continue;
        const pkg = (await res.json()) as { version?: string };
        const latestVersion = (pkg.version || currentVersion).replace(/^v/i, '');
        return {
          hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
          currentVersion,
          latestVersion,
          tagName: `pc-v${latestVersion}`,
          releaseTitle: `音響再生装置 〇一 PC v${latestVersion}`,
          releaseNotes: '检测到主分支存在新版 PC 客户端，请前往 GitHub Releases 下载更新。',
          downloadUrl: releasesPage,
          releasePageUrl: releasesPage,
          isDirectExe: false,
        };
      } catch {
        // next mirror
      }
    }
    throw new Error('无法连接 GitHub 检查更新，请检查网络或代理后重试');
  }

  const tagName = matchedRelease.tag_name || `pc-v${currentVersion}`;
  const latestVersion = tagName.replace(/^pc-v/i, '').replace(/^v/i, '');
  const assets = matchedRelease.assets || [];
  const setupAsset = assets.find((a) => /setup.*\.exe$/i.test(a.name || ''));
  const portableAsset = assets.find((a) => /portable.*\.exe$/i.test(a.name || ''));
  const anyExe = setupAsset || portableAsset || assets.find((a) => /\.exe$/i.test(a.name || ''));

  const releasePageUrl = matchedRelease.html_url || releasesPage;
  const downloadUrl = anyExe?.browser_download_url || releasePageUrl;

  return {
    hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
    currentVersion,
    latestVersion,
    tagName,
    releaseTitle: matchedRelease.name || `音響再生装置 〇一 PC ${tagName}`,
    releaseNotes: (matchedRelease.body || '').trim() || '包含性能优化与功能更新。',
    downloadUrl,
    portableUrl: portableAsset?.browser_download_url,
    releasePageUrl,
    isDirectExe: Boolean(anyExe?.browser_download_url),
  };
}

export async function downloadPcUpdateExe(
  downloadUrl: string,
  latestVersion: string,
  onProgress: (p: PcUpdateDownloadProgress) => void
): Promise<string> {
  const dir = path.join(os.tmpdir(), 'onkyo-pc-updates');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const cleanFileName =
    path.basename(downloadUrl.split('?')[0]) || `OnkyoUnit01-PC-${latestVersion}.exe`;
  const destPath = path.join(dir, cleanFileName);

  const candidates: Array<{ url: string; usingMirror: boolean }> = [
    { url: `https://ghfast.top/${downloadUrl}`, usingMirror: true },
    { url: `https://gh-proxy.com/${downloadUrl}`, usingMirror: true },
    { url: downloadUrl, usingMirror: false },
  ];

  let lastErr: Error | null = null;

  for (const cand of candidates) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      const res = await fetch(cand.url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'OnkyoUnit01-PC-Updater/1.0' },
      });
      clearTimeout(timeout);

      if (!res.ok || !res.body) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        lastErr = new Error('Mirror returned HTML instead of EXE');
        continue;
      }

      const totalBytes = Number(res.headers.get('content-length') || 0);
      const tmpPath = `${destPath}.part`;
      const ws = fs.createWriteStream(tmpPath);
      const reader = res.body.getReader();
      let bytesWritten = 0;
      let lastEmit = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          ws.write(Buffer.from(value));
          bytesWritten += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 120) {
            lastEmit = now;
            const percent =
              totalBytes > 0 ? Math.min(99, Math.round((bytesWritten / totalBytes) * 100)) : 0;
            onProgress({
              bytesWritten,
              totalBytes,
              percent,
              usingMirror: cand.usingMirror,
            });
          }
        }
      }

      await new Promise<void>((resolve, reject) => {
        ws.on('finish', () => resolve());
        ws.on('error', reject);
        ws.end();
      });

      if (bytesWritten < 1_000_000) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        lastErr = new Error('下载文件不完整');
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
      onProgress({
        bytesWritten,
        totalBytes: totalBytes || bytesWritten,
        percent: 100,
        usingMirror: cand.usingMirror,
      });
      return destPath;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastErr || new Error('下载更新安装包失败，请点击前往 GitHub 手动下载');
}

export async function launchPcInstaller(filePath: string): Promise<void> {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('安装包文件不存在，请重新下载');
  }
  const errMsg = await shell.openPath(filePath);
  if (errMsg) {
    throw new Error(`无法启动安装包：${errMsg}`);
  }
}
