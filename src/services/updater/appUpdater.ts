import { NativeModules, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { HD_APP_VERSION, IS_TABLET_HD } from '@/config/appVariant';

export const APP_REPO_OWNER = 'guresu-kakaka';
export const APP_REPO_NAME = 'mymusic';
export const PHONE_APP_VERSION = '1.2.22';
export const CURRENT_APP_VERSION = IS_TABLET_HD ? HD_APP_VERSION : PHONE_APP_VERSION;

export interface AppUpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  isDirectApk: boolean;
  source: 'release' | 'main_branch';
}

export interface ApkDownloadProgress {
  bytesWritten: number;
  totalBytes: number;
  percent: number;
  usingMirror: boolean;
  mirrorLabel?: string;
}

const RAW_BASE_MIRRORS = [
  `https://gh-proxy.org/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
  `https://ghfast.top/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
  `https://gh-proxy.com/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
  `https://ghproxy.net/https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
  `https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main`,
];

const DOWNLOAD_MIRRORS: Array<{ prefix: string; label: string }> = [
  { prefix: 'https://gh-proxy.org/', label: '高速镜像线路 1' },
  { prefix: 'https://ghfast.top/', label: '高速镜像线路 2' },
  { prefix: 'https://gh-proxy.com/', label: '高速镜像线路 3' },
  { prefix: 'https://ghproxy.net/', label: '高速镜像线路 4' },
];

export function buildDirectApkUrl(
  latestVersion: string,
  isTabletHd = IS_TABLET_HD
): string {
  const cleanVer = latestVersion.replace(/^(?:hd-)?v/i, '').trim();
  if (isTabletHd) {
    return `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases/download/hd-v${cleanVer}/OnkyoUnit01-HD-hd-v${cleanVer}.apk`;
  }
  return `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases/download/v${cleanVer}/OnkyoUnit01-v${cleanVer}.apk`;
}

export function extractChangelogForVersion(
  markdown: string,
  version: string,
  isTabletHd = IS_TABLET_HD
): string {
  const cleanVer = version.replace(/^(?:hd-)?v/i, '').trim();
  const escaped = cleanVer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagPrefix = isTabletHd ? 'hd-v' : 'v';
  const re = new RegExp(
    `#{2,3}\\s*[\`\\[]?${tagPrefix}${escaped}[^\\n]*\\n([\\s\\S]*?)(?=\\n#{2,3}\\s|\\n---|$)`,
    'i'
  );
  const m = markdown.match(re);
  if (m && m[1]?.trim()) {
    return m[1].trim();
  }
  return isTabletHd
    ? `发现平板 HD 新版本 v${cleanVer}，可在应用内直接下载并安装。`
    : `发现新版本 v${cleanVer}，可在应用内直接下载并安装。`;
}

interface NativeAppInstaller {
  canRequestPackageInstalls(): Promise<boolean>;
  openUnknownSourcesSettings(): Promise<boolean>;
  installApk(filePath: string): Promise<'LAUNCHED' | 'NEED_PERMISSION'>;
  isIgnoringBatteryOptimizations?: () => Promise<boolean>;
  requestIgnoreBatteryOptimizations?: () => Promise<string>;
}

function getNativeInstaller(): NativeAppInstaller | undefined {
  if (Platform.OS !== 'android') return undefined;
  return NativeModules?.AppInstaller as NativeAppInstaller | undefined;
}

export function isInAppApkInstallSupported(): boolean {
  return Boolean(getNativeInstaller()?.installApk);
}

export async function requestAndroidBatteryKeepAlive(): Promise<string> {
  const installer = getNativeInstaller();
  if (!installer?.requestIgnoreBatteryOptimizations) {
    return 'UNSUPPORTED';
  }
  return installer.requestIgnoreBatteryOptimizations();
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = b.replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'OnkyoUnit01-Updater/1.2',
        Accept: 'application/vnd.github+json, application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks GitHub Releases first (picking platform-specific .apk asset when present),
 * then falls back to reading main branch version config + CHANGELOG.md via 4 mainland mirrors
 * for BOTH Phone (app.json) and Tablet HD (src/config/appVariant.ts).
 * Always resolves a direct .apk download URL on Android and never redirects to GitHub web pages.
 */
export async function checkAppUpdate(
  currentVersion = CURRENT_APP_VERSION
): Promise<AppUpdateCheckResult> {
  const tagRegex = IS_TABLET_HD ? /^hd-v\d/i : /^v\d/i;

  // 1. Check GitHub Releases strictly filtered by variant tag channel (v* vs hd-v*)
  let latestReleaseResult: AppUpdateCheckResult | null = null;
  try {
    const relsRes = await fetchWithTimeout(
      `https://api.github.com/repos/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases?per_page=30`
    );
    if (relsRes.ok) {
      const rels = (await relsRes.json()) as Array<{
        tag_name?: string;
        name?: string;
        body?: string;
        html_url?: string;
        draft?: boolean;
        prerelease?: boolean;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      }>;
      const matchedRel = (Array.isArray(rels) ? rels : []).find(
        (r) => !r.draft && tagRegex.test(r.tag_name || '')
      );
      if (matchedRel) {
        const latestVersion = (matchedRel.tag_name || matchedRel.name || currentVersion)
          .replace(/^hd-v/i, '')
          .replace(/^v/i, '');
        const assets = matchedRel.assets || [];
        const matchedAsset = assets.find((a) =>
          (a.name || '').toLowerCase().endsWith('.apk')
        );
        const directApkUrl =
          matchedAsset?.browser_download_url ||
          buildDirectApkUrl(latestVersion, IS_TABLET_HD);
        latestReleaseResult = {
          hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
          currentVersion,
          latestVersion,
          releaseNotes: (
            matchedRel.body || '发现新版本，可在应用内直接下载并安装。'
          ).trim(),
          downloadUrl: directApkUrl,
          isDirectApk: Platform.OS === 'android',
          source: 'release',
        };
        if (latestReleaseResult.hasUpdate) {
          return latestReleaseResult;
        }
      }
    }
  } catch {
    // Fall through to mainland mirror check (works for both Phone and Tablet HD)
  }

  // 2. Mainland-friendly mirror fallback: inspect main branch version & CHANGELOG.md
  for (const base of RAW_BASE_MIRRORS) {
    try {
      let latestVersion = '';
      if (IS_TABLET_HD) {
        const rawRes = await fetchWithTimeout(`${base}/src/config/appVariant.ts`, 8000);
        if (!rawRes.ok) continue;
        const text = await rawRes.text();
        const match = text.match(/HD_APP_VERSION\s*=\s*['"]([0-9.]+)['"]/);
        if (!match?.[1]) continue;
        latestVersion = match[1];
      } else {
        const rawRes = await fetchWithTimeout(`${base}/app.json`, 8000);
        if (!rawRes.ok) continue;
        const appCfg = (await rawRes.json()) as {
          expo?: { version?: string; ios?: { buildNumber?: string } };
        };
        if (!appCfg.expo?.version) continue;
        latestVersion = appCfg.expo.version;
      }

      const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
      if (hasUpdate || !latestReleaseResult) {
        let releaseNotes = hasUpdate
          ? IS_TABLET_HD
            ? `发现平板 HD 新版本 v${latestVersion}，可在应用内直接下载并安装。`
            : `发现新版本 v${latestVersion}，可在应用内直接下载并安装。`
          : IS_TABLET_HD
            ? `当前平板 HD 版 v${currentVersion} 已是最新版本。`
            : `当前已是最新版本 v${currentVersion}。`;

        if (hasUpdate) {
          try {
            const clRes = await fetchWithTimeout(`${base}/CHANGELOG.md`, 6000);
            if (clRes.ok) {
              const md = await clRes.text();
              releaseNotes = extractChangelogForVersion(md, latestVersion, IS_TABLET_HD);
            }
          } catch {
            // Optional release notes fetch
          }
        }

        return {
          hasUpdate,
          currentVersion,
          latestVersion,
          releaseNotes,
          downloadUrl: buildDirectApkUrl(latestVersion, IS_TABLET_HD),
          isDirectApk: Platform.OS === 'android',
          source: 'main_branch',
        };
      }
      break;
    } catch {
      // Try next mirror
    }
  }

  if (latestReleaseResult) {
    return latestReleaseResult;
  }

  throw new Error('暂时无法连接更新服务器，请检查网络连接后在应用内重试');
}

export async function triggerInstallLocalApk(
  localUri: string
): Promise<'LAUNCHED' | 'NEED_PERMISSION'> {
  const installer = getNativeInstaller();
  if (!installer) {
    throw new Error('当前设备不支持应用内自动安装 APK');
  }
  return installer.installApk(localUri);
}

/**
 * Downloads the release APK inside the app (trying 4 mainland mirrors + direct fallback)
 * and immediately invokes the native Android package installer via FileProvider.
 */
export async function downloadAndInstallAndroidApk(
  downloadUrl: string,
  version: string,
  onProgress?: (progress: ApkDownloadProgress) => void
): Promise<{ localUri: string; installStatus: 'LAUNCHED' | 'NEED_PERMISSION' }> {
  const installer = getNativeInstaller();
  if (!installer) {
    throw new Error('当前安装包未包含原生安装器，请使用正式版 APK 更新');
  }
  if (!FileSystem.cacheDirectory) {
    throw new Error('无法访问应用缓存目录');
  }

  const effectiveUrl = downloadUrl.toLowerCase().endsWith('.apk')
    ? downloadUrl
    : buildDirectApkUrl(version, IS_TABLET_HD);

  const safeVer = version.replace(/[^0-9a-zA-Z._-]/g, '_');
  const destUri = `${FileSystem.cacheDirectory}OnkyoUnit01-${IS_TABLET_HD ? 'HD-' : ''}v${safeVer}.apk`;

  // Clean up any stale partial download first
  await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});

  const candidates: Array<{ url: string; usingMirror: boolean; mirrorLabel: string }> = [];
  if (/^https:\/\/github\.com\//i.test(effectiveUrl)) {
    for (const mirror of DOWNLOAD_MIRRORS) {
      candidates.push({
        url: `${mirror.prefix}${effectiveUrl}`,
        usingMirror: true,
        mirrorLabel: mirror.label,
      });
    }
  }
  candidates.push({
    url: effectiveUrl,
    usingMirror: false,
    mirrorLabel: '官方直连线路',
  });

  let lastError: Error | null = null;
  let downloadedUri: string | null = null;
  let saw404 = false;

  for (const candidate of candidates) {
    try {
      await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      onProgress?.({
        bytesWritten: 0,
        totalBytes: 0,
        percent: 0,
        usingMirror: candidate.usingMirror,
        mirrorLabel: candidate.mirrorLabel,
      });

      const resumable = FileSystem.createDownloadResumable(
        candidate.url,
        destUri,
        {
          headers: {
            'User-Agent': 'OnkyoUnit01-Updater/1.2',
          },
        },
        (data) => {
          const total = data.totalBytesExpectedToWrite > 0 ? data.totalBytesExpectedToWrite : 0;
          const written = data.totalBytesWritten || 0;
          const percent = total > 0 ? Math.min(100, Math.round((written / total) * 100)) : 0;
          onProgress?.({
            bytesWritten: written,
            totalBytes: total,
            percent,
            usingMirror: candidate.usingMirror,
            mirrorLabel: candidate.mirrorLabel,
          });
        }
      );

      const res = await resumable.downloadAsync();
      if (!res || res.status < 200 || res.status >= 300) {
        if (res?.status === 404) {
          saw404 = true;
        }
        throw new Error(`${candidate.mirrorLabel}返回 HTTP ${res?.status ?? 'ERR'}`);
      }

      const contentTypeHeader = Object.entries(res.headers || {}).find(
        ([k]) => k.toLowerCase() === 'content-type'
      )?.[1];
      const ct = String(contentTypeHeader || '').toLowerCase();
      if (ct.includes('text/html') || ct.includes('application/json')) {
        throw new Error(`${candidate.mirrorLabel}未返回有效安装包，正在切换线路`);
      }

      const info = await FileSystem.getInfoAsync(res.uri);
      const size = info.exists && 'size' in info ? info.size : 0;
      if (!info.exists || size < 5 * 1024 * 1024) {
        throw new Error(`${candidate.mirrorLabel}安装包不完整，正在切换线路重试`);
      }

      downloadedUri = res.uri;
      break;
    } catch (err) {
      await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      lastError = err instanceof Error ? err : new Error('下载失败');
    }
  }

  if (!downloadedUri) {
    if (saw404) {
      throw new Error('新版安装包仍在云端构建中，请 2～3 分钟后在应用内点击重试');
    }
    throw lastError ?? new Error('所有更新线路均下载失败，请检查网络后在应用内重试');
  }

  const installStatus = await installer.installApk(downloadedUri);
  return { localUri: downloadedUri, installStatus };
}
