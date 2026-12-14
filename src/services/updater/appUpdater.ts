import { Platform } from 'react-native';

export const APP_REPO_OWNER = 'guresu-kakaka';
export const APP_REPO_NAME = 'mymusic';
export const CURRENT_APP_VERSION = '1.2.1';

export interface AppUpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  source: 'release' | 'main_branch';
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
 * then falls back to reading main branch app.json version & Actions build page.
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
      latestReleaseResult = {
        hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
        currentVersion,
        latestVersion,
        releaseNotes: (rel.body || '发现新版本，可点击下载安装。').trim(),
        downloadUrl:
          matchedAsset?.browser_download_url || rel.html_url || `${repoWeb}/releases`,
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
        return {
          hasUpdate,
          currentVersion,
          latestVersion,
          releaseNotes: hasUpdate
            ? `仓库已发布 v${latestVersion}，可前往 GitHub Releases / Actions 下载最新安装包。`
            : `当前已是最新版本 v${currentVersion}。`,
          downloadUrl:
            Platform.OS === 'ios' ? `${repoWeb}/actions` : `${repoWeb}/releases`,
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
