import { request } from '@kit.BasicServicesKit';
import { common, bundleManager } from '@kit.AbilityKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { http } from '@kit.NetworkKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { httpRequestText } from './HttpUtil';

const LOG_DOMAIN = 0x0000;
const LOG_TAG = 'MymusicUpdate';

const REPO_OWNER = 'guresu-kakaka';
const REPO_NAME = 'mymusic';

// 国内 HAP 资源站（投稿 id=1757）：匿名可读版本清单，作为版本探测补充源；
// 下载一律走应用内多线路高速镜像直链，全程不跳转 GitHub 或浏览器。
const CN_APP_ID = '1757';
const CN_LIST_URL = `https://www.sydxky.cn/api/detail_release_assets.php?action=list&app_id=${CN_APP_ID}`;
const CN_DETAIL_URL = `https://www.sydxky.cn/detail.php?id=${CN_APP_ID}`;

interface MirrorEndpoint {
  prefix: string;
  label: string;
}

interface DownloadCandidate {
  url: string;
  label: string;
}

const RAW_BASE_MIRRORS: string[] = [
  `https://gh-proxy.org/https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`,
  `https://ghfast.top/https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`,
  `https://gh-proxy.com/https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`,
  `https://ghproxy.net/https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`,
  `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`,
];

const DOWNLOAD_MIRRORS: MirrorEndpoint[] = [
  { prefix: 'https://gh-proxy.org/', label: '高速镜像线路 1' },
  { prefix: 'https://ghfast.top/', label: '高速镜像线路 2' },
  { prefix: 'https://gh-proxy.com/', label: '高速镜像线路 3' },
  { prefix: 'https://ghproxy.net/', label: '高速镜像线路 4' },
];

export interface UpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  downloadUrl: string;
  releaseUrl: string;
  tag: string;
}

interface ReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface ReleaseEntry {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: ReleaseAsset[];
}

interface CnRelease {
  tag?: string;
  name?: string;
}

interface CnResp {
  success?: boolean;
  release?: CnRelease;
}

/** 语义版本逐段比较：a>b 返回 1，a<b 返回 -1，相等 0。 */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = b.replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) {
      return va > vb ? 1 : -1;
    }
  }
  return 0;
}

export class UpdateService {
  private static instance: UpdateService | null = null;
  private context: common.UIAbilityContext | null = null;

  static getInstance(): UpdateService {
    if (!UpdateService.instance) {
      UpdateService.instance = new UpdateService();
    }
    return UpdateService.instance;
  }

  init(context: common.UIAbilityContext): void {
    this.context = context;
  }

  private readCurrentVersion(): string {
    try {
      const info = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      return info.versionName || '';
    } catch {
      return '';
    }
  }

  private buildDirectHapUrl(version: string): string {
    const cleanVer = version.replace(/^harmony-v/i, '').replace(/^v/i, '').trim();
    return `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/harmony-v${cleanVer}/OnkyoUnit01-harmonyOS-v${cleanVer}.hap`;
  }

  /**
   * 查询 GitHub Releases，仅取 harmony-v* 通道（排除 Android v* / hd-v* / PC pc-v*）。
   * 网络异常或无匹配 release 时返回 null，交由国内镜像与国内源兜底。
   */
  private async fetchGithubUpdate(current: string): Promise<UpdateInfo | null> {
    const apiUrl = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=40`;
    const headers: Record<string, string> = {};
    headers['Accept'] = 'application/vnd.github+json';
    const res = await httpRequestText(apiUrl, http.RequestMethod.GET, headers, undefined, 10000);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`更新服务返回 HTTP ${res.statusCode}`);
    }

    let rels: ReleaseEntry[] = [];
    try {
      rels = JSON.parse(res.body) as ReleaseEntry[];
    } catch {
      throw new Error('更新信息解析失败');
    }
    if (!Array.isArray(rels)) {
      return null;
    }

    const matched = rels.find((r: ReleaseEntry) =>
      !r.draft && !r.prerelease && /^harmony-v/i.test(r.tag_name || '')
    );
    if (!matched) {
      return null;
    }

    const latestVersion = (matched.tag_name || '').replace(/^harmony-v/i, '');
    const assets = matched.assets || [];
    const hap = assets.find((a: ReleaseAsset) =>
      (a.name || '').toLowerCase().endsWith('.hap')
    );
    return {
      hasUpdate: compareVersions(latestVersion, current) > 0,
      currentVersion: current,
      latestVersion,
      releaseNotes: (matched.body || '').trim(),
      downloadUrl: hap?.browser_download_url || this.buildDirectHapUrl(latestVersion),
      releaseUrl: '',
      tag: matched.tag_name || `harmony-v${latestVersion}`,
    };
  }

  /**
   * 国内高速镜像探测：直接读取仓库 harmonyOS/AppScope/app.json5 中的 versionName，
   * 避免 api.github.com 在国内受限时漏检新版本。
   */
  private async fetchMirrorUpdate(current: string): Promise<UpdateInfo | null> {
    const headers: Record<string, string> = {};
    headers['Accept'] = 'text/plain, application/json, */*';
    for (let i = 0; i < RAW_BASE_MIRRORS.length; i++) {
      const url = `${RAW_BASE_MIRRORS[i]}/harmonyOS/AppScope/app.json5`;
      try {
        const res = await httpRequestText(url, http.RequestMethod.GET, headers, undefined, 8000);
        if (res.statusCode < 200 || res.statusCode >= 300) {
          continue;
        }
        const m = /"versionName"\s*:\s*"([^"]+)"/.exec(res.body);
        if (!m || !m[1]) {
          continue;
        }
        const latestVersion = m[1].trim();
        const hasUpdate = compareVersions(latestVersion, current) > 0;
        return {
          hasUpdate,
          currentVersion: current,
          latestVersion,
          releaseNotes: hasUpdate ? `发现 HarmonyOS 新版本 v${latestVersion}，可在应用内直接下载安装包。` : '',
          downloadUrl: this.buildDirectHapUrl(latestVersion),
          releaseUrl: '',
          tag: `harmony-v${latestVersion}`,
        };
      } catch {
        // 切换下一条镜像线路
      }
    }
    return null;
  }

  /**
   * 查询国内 HAP 资源站清单接口，读取到新版本号后拼装安装包直链供应用内镜像下载。
   */
  private async fetchCnUpdate(current: string): Promise<UpdateInfo | null> {
    const headers: Record<string, string> = {};
    headers['Referer'] = CN_DETAIL_URL;
    headers['Accept'] = 'application/json';
    const res = await httpRequestText(
      CN_LIST_URL,
      http.RequestMethod.GET,
      headers,
      undefined,
      10000
    );
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return null;
    }

    let data: CnResp;
    try {
      data = JSON.parse(res.body) as CnResp;
    } catch {
      return null;
    }
    if (!data || data.success === false || !data.release) {
      return null;
    }

    const rawTag = data.release.tag || '';
    const latestVersion = rawTag.replace(/^harmony-v/i, '').replace(/^v/i, '');
    if (!latestVersion) {
      return null;
    }

    return {
      hasUpdate: compareVersions(latestVersion, current) > 0,
      currentVersion: current,
      latestVersion,
      releaseNotes: data.release.name || '',
      downloadUrl: this.buildDirectHapUrl(latestVersion),
      releaseUrl: '',
      tag: rawTag || `harmony-v${latestVersion}`,
    };
  }

  /**
   * 多源应用内检查更新：GitHub Releases + 4 条国内高速镜像 + 国内资源站兜底。
   * 取版本号最高者，并始终提供安装包直链以供应用内下载（不跳转任何外部网页）。
   */
  async checkForUpdate(): Promise<UpdateInfo> {
    const current = this.readCurrentVersion();
    const fallback: UpdateInfo = {
      hasUpdate: false,
      currentVersion: current,
      latestVersion: current,
      releaseNotes: '',
      downloadUrl: '',
      releaseUrl: '',
      tag: '',
    };

    const results: UpdateInfo[] = [];
    try {
      const gh = await this.fetchGithubUpdate(current);
      if (gh) {
        results.push(gh);
      }
    } catch {
      // ignore
    }

    if (results.length === 0 || !results[0].hasUpdate) {
      try {
        const mirror = await this.fetchMirrorUpdate(current);
        if (mirror) {
          results.push(mirror);
        }
      } catch {
        // ignore
      }
    }

    try {
      const cn = await this.fetchCnUpdate(current);
      if (cn) {
        results.push(cn);
      }
    } catch {
      // ignore
    }

    if (results.length === 0) {
      return fallback;
    }

    let picked: UpdateInfo = results[0];
    for (let i = 1; i < results.length; i++) {
      const cand = results[i];
      const cmp = compareVersions(cand.latestVersion, picked.latestVersion);
      if (cmp > 0 || (cmp === 0 && !picked.releaseNotes && cand.releaseNotes)) {
        picked = cand;
      }
    }
    return picked;
  }

  private removeIfExists(filePath: string): void {
    try {
      if (fs.accessSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // ignore
    }
  }

  private async downloadSingleFile(
    ctx: common.UIAbilityContext,
    url: string,
    dest: string,
    onProgress: (pct: number) => void
  ): Promise<void> {
    this.removeIfExists(dest);
    const config: request.DownloadConfig = {
      url,
      filePath: dest,
      enableMetered: true,
      enableRoaming: true,
    };
    const task = await request.downloadFile(ctx, config);
    return new Promise<void>((resolve, reject) => {
      task.on('progress', (received: number, total: number) => {
        if (total > 0) {
          onProgress(Math.min(100, Math.round((received / total) * 100)));
        }
      });
      task.on('complete', () => resolve());
      task.on('fail', (code: number) => reject(new Error(`安装包下载失败（${code}）`)));
    });
  }

  /**
   * 应用内多线路下载 hap 到应用私有目录，依次尝试 4 条国内高速镜像与官方直连，
   * 校验文件完整性后返回本地路径；全程不跳转 GitHub 或系统浏览器。
   */
  async downloadHap(
    downloadUrl: string,
    onProgress: (pct: number) => void,
    onMirrorChange?: (label: string) => void
  ): Promise<string> {
    if (!this.context) {
      throw new Error('更新服务未初始化');
    }
    if (!downloadUrl) {
      throw new Error('未获取到安装包直链地址');
    }
    const dir = `${this.context.filesDir}/update`;
    try {
      fs.mkdirSync(dir, true);
    } catch (e) {
      hilog.error(LOG_DOMAIN, LOG_TAG, 'mkdir update dir failed: %{public}s', JSON.stringify(e));
    }
    const dest = `${dir}/OnkyoUnit01-update.hap`;

    const candidates: DownloadCandidate[] = [];
    if (/^https:\/\/github\.com\//i.test(downloadUrl)) {
      for (let i = 0; i < DOWNLOAD_MIRRORS.length; i++) {
        const m = DOWNLOAD_MIRRORS[i];
        candidates.push({
          url: `${m.prefix}${downloadUrl}`,
          label: m.label,
        });
      }
    }
    candidates.push({
      url: downloadUrl,
      label: '官方直连线路',
    });

    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (onMirrorChange) {
        onMirrorChange(cand.label);
      }
      onProgress(0);
      try {
        await this.downloadSingleFile(this.context, cand.url, dest, onProgress);
        const stat = fs.statSync(dest);
        if (!stat || stat.size < 512 * 1024) {
          this.removeIfExists(dest);
          continue;
        }
        onProgress(100);
        return dest;
      } catch (e) {
        hilog.error(LOG_DOMAIN, LOG_TAG, 'download candidate failed (%{public}s): %{public}s', cand.label, JSON.stringify(e));
        this.removeIfExists(dest);
      }
    }

    throw new Error('所有更新线路均下载失败，请检查网络后在应用内重试');
  }
}
