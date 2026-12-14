import { NativeModules, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

export const APP_REPO_OWNER = 'guresu-kakaka';
export const APP_REPO_NAME = 'mymusic';
export const CURRENT_APP_VERSION = '1.2.3';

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
}

interface NativeAppInstaller {
  canRequestPackageInstalls(): Promise<boolean>;
  openUnknownSourcesSettings(): Promise<boolean>;
  installApk(filePath: string): Promise<'LAUNCHED' | 'NEED_PERMISSION'>;
}

function getNativeInstaller(): NativeAppInstaller | undefined {
  if (Platform.OS !== 'android') return undefined;
  return NativeModules?.AppInstaller as NativeAppInstaller | undefined;
}

export function isInAppApkInstallSupported(): boolean {
  return Boolean(getNativeInstaller()?.installApk);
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
 * Checks GitHub Releases first (picking platform-specific .apk/.ipa asset when present),
 * then falls back to reading main branch app.json version (with gh-proxy mirror).
 */
export async function checkAppUpdate(
  currentVersion = CURRENT_APP_VERSION
): Promise<AppUpdateCheckResult> {
  const repoWeb = `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}`;

  // 1. Check GitHub Releases (latest published .apk/.ipa)
  let latestReleaseResult: AppUpdateCheckResult | null = null;
  try {
    const relRes = await fetchWithTimeout(
      `https://api.github.com/repos/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases/latest`
    );
    if (relRes.ok) {
      const rel = (await relRes.json()) as {
        tag_name?: string;
        name?: string;
        body?: string;
        html_url?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const latestVersion = (rel.tag_name || rel.name || currentVersion).replace(/^v/i, '');
      const assets = rel.assets || [];
      const wantedExt = Platform.OS === 'ios' ? '.ipa' : '.apk';
      const matchedAsset = assets.find((a) =>
        (a.name || '').toLowerCase().endsWith(wantedExt)
      );
      const dlUrl =
        matchedAsset?.browser_download_url || rel.html_url || `${repoWeb}/releases`;
      latestReleaseResult = {
        hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
        currentVersion,
        latestVersion,
        releaseNotes: (rel.body || '发现新版本，可在 App 内直接下载并安装。').trim(),
        downloadUrl: dlUrl,
        isDirectApk:
          Platform.OS === 'android' && dlUrl.toLowerCase().endsWith('.apk'),
        source: 'release',
      };
      if (latestReleaseResult.hasUpdate) {
        return latestReleaseResult;
      }
    }
  } catch {
    // Fall through to main branch check
  }

  // 2. Fallback: inspect main branch app.json (with gh-proxy mirror for mainland networks)
  const rawUrls = [
    `https://raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main/app.json`,
    `https://gh-proxy.org/raw.githubusercontent.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/main/app.json`,
  ];
  for (const rawUrl of rawUrls) {
    try {
      const rawRes = await fetchWithTimeout(rawUrl);
      if (!rawRes.ok) continue;
      const appCfg = (await rawRes.json()) as {
        expo?: { version?: string; ios?: { buildNumber?: string } };
      };
      const latestVersion = appCfg.expo?.version || currentVersion;
      const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
      if (hasUpdate || !latestReleaseResult) {
        const expectedApkUrl = `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/releases/download/v${latestVersion}/OnkyoUnit01-v${latestVersion}.apk`;
        return {
          hasUpdate,
          currentVersion,
          latestVersion,
          releaseNotes: hasUpdate
            ? `仓库已发布 v${latestVersion}，如安装包仍在云端构建中，请稍候 2～3 分钟再试。`
            : `当前已是最新版本 v${currentVersion}。`,
          downloadUrl:
            Platform.OS === 'ios'
              ? `${repoWeb}/actions`
              : hasUpdate
                ? expectedApkUrl
                : `${repoWeb}/releases`,
          isDirectApk: Platform.OS === 'android' && hasUpdate,
          source: 'main_branch',
        };
      }
    } catch {
      // Try next mirror
    }
  }

  if (latestReleaseResult) {
    return latestReleaseResult;
  }

  throw new Error('无法连接 GitHub 检查更新，请检查网络后重试');
}

export async function triggerInstallLocalApk(
  localUri: string
): Promise<'LAUNCHED' | 'NEED_PERMISSION'> {
  const installer = getNativeInstaller();
  if (!installer) {
    throw new Error('当前设备不支持 App 内自动安装 APK');
  }
  return installer.installApk(localUri);
}

/**
 * Downloads the release APK inside the app (with gh-proxy mirror + direct fallback)
 * and immediately invokes the native Android package installer via FileProvider.
 */
export async function downloadAndInstallAndroidApk(
  downloadUrl: string,
  version: string,
  onProgress?: (progress: ApkDownloadProgress) => void
): Promise<{ localUri: string; installStatus: 'LAUNCHED' | 'NEED_PERMISSION' }> {
  const installer = getNativeInstaller();
  if (!installer) {
    throw new Error('当前安装包未包含原生安装器，请先完成本次更新');
  }
  if (!FileSystem.cacheDirectory) {
    throw new Error('无法访问应用缓存目录');
  }

  const safeVer = version.replace(/[^0-9a-zA-Z._-]/g, '_');
  const destUri = `${FileSystem.cacheDirectory}OnkyoUnit01-v${safeVer}.apk`;

  // Clean up any stale partial download first
  await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});

  const candidates: Array<{ url: string; usingMirror: boolean }> = [];
  if (/^https:\/\/github\.com\//i.test(downloadUrl)) {
    candidates.push({
      url: `https://gh-proxy.org/${downloadUrl}`,
      usingMirror: true,
    });
  }
  candidates.push({ url: downloadUrl, usingMirror: false });

  let lastError: Error | null = null;
  let downloadedUri: string | null = null;

  for (const candidate of candidates) {
    try {
      await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      onProgress?.({
        bytesWritten: 0,
        totalBytes: 0,
        percent: 0,
        usingMirror: candidate.usingMirror,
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
          });
        }
      );

      const res = await resumable.downloadAsync();
      if (!res || res.status < 200 || res.status >= 300) {
        throw new Error(`下载失败（HTTP ${res?.status ?? 'ERR'}）`);
      }

      const info = await FileSystem.getInfoAsync(res.uri);
      const size = info.exists && 'size' in info ? info.size : 0;
      if (!info.exists || size < 1024 * 1024) {
        throw new Error('下载的安装包不完整，正在切换线路重试');
      }

      downloadedUri = res.uri;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('下载失败');
    }
  }

  if (!downloadedUri) {
    throw lastError ?? new Error('安装包下载失败，请检查网络后重试');
  }

  const installStatus = await installer.installApk(downloadedUri);
  return { localUri: downloadedUri, installStatus };
}
