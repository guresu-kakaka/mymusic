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

// 国内 HAP 资源站（投稿 id=1757）：匿名可读版本与资产清单；安装包直链需登录态，
// 因此国内源仅用于版本探测兜底，实际下载仍走 GitHub 直链，无直链时回退浏览器详情页。
const CN_APP_ID = '1757';
const CN_LIST_URL = `https://www.sydxky.cn/api/detail_release_assets.php?action=list&app_id=${CN_APP_ID}`;
const CN_DETAIL_URL = `https://www.sydxky.cn/detail.php?id=${CN_APP_ID}`;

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

  /**
   * 查询 GitHub Releases，仅取 harmony-v* 通道（排除 Android v* / hd-v*）。
   * 网络异常或无匹配 release 时返回 null，交由国内源兜底。
   */
  private async fetchGithubUpdate(current: string): Promise<UpdateInfo | null> {
    const apiUrl = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=15`;
    const headers: Record<string, string> = {};
    headers['Accept'] = 'application/vnd.github+json';
    const res = await httpRequestText(apiUrl, http.RequestMethod.GET, headers, undefined, 10000);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`GitHub 返回 HTTP ${res.statusCode}`);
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
    const releaseListUrl = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;
    return {
      hasUpdate: compareVersions(latestVersion, current) > 0,
      currentVersion: current,
      latestVersion,
      releaseNotes: (matched.body || '').trim(),
      downloadUrl: hap?.browser_download_url || '',
      releaseUrl: matched.html_url || releaseListUrl,
      tag: matched.tag_name || '',
    };
  }

  /**
   * 查询国内 HAP 资源站清单接口。匿名可读版本号；安装包直链需登录态，故 downloadUrl 留空，
   * 下载回退浏览器打开详情页。读取失败或无数据时返回 null。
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
    const latestVersion = rawTag.replace(/^harmony-v/i, '');
    if (!latestVersion) {
      return null;
    }

    return {
      hasUpdate: compareVersions(latestVersion, current) > 0,
      currentVersion: current,
      latestVersion,
      releaseNotes: data.release.name || '',
      downloadUrl: '',
      releaseUrl: CN_DETAIL_URL,
      tag: rawTag,
    };
  }

  /**
   * 双源检查更新：GitHub 为主、国内资源站兜底。两源均可达时取版本号较高者；
   * 版本相同优先 GitHub（其 hap 直链可应用内下载）。两源均不可达时返回无更新兜底。
   */
  async checkForUpdate(): Promise<UpdateInfo> {
    const current = this.readCurrentVersion();
    const releaseListUrl = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;
    const fallback: UpdateInfo = {
      hasUpdate: false,
      currentVersion: current,
      latestVersion: current,
      releaseNotes: '',
      downloadUrl: '',
      releaseUrl: releaseListUrl,
      tag: '',
    };

    let gh: UpdateInfo | null = null;
    try {
      gh = await this.fetchGithubUpdate(current);
    } catch {
      gh = null;
    }
    let cn: UpdateInfo | null = null;
    try {
      cn = await this.fetchCnUpdate(current);
    } catch {
      cn = null;
    }

    if (!gh && !cn) {
      return fallback;
    }
    if (gh && !cn) {
      return gh;
    }
    if (cn && !gh) {
      return cn;
    }
    const picked = compareVersions((cn as UpdateInfo).latestVersion, (gh as UpdateInfo).latestVersion) > 0
      ? (cn as UpdateInfo)
      : (gh as UpdateInfo);
    return picked;
  }

  /** 下载 hap 到应用私有目录，返回本地路径；进度回调 0~100。 */
  async downloadHap(downloadUrl: string, onProgress: (pct: number) => void): Promise<string> {
    if (!this.context) {
      throw new Error('更新服务未初始化');
    }
    if (!downloadUrl) {
      throw new Error('未获取到安装包地址');
    }
    const dir = `${this.context.filesDir}/update`;
    try {
      fs.mkdirSync(dir, true);
    } catch (e) {
      hilog.error(LOG_DOMAIN, LOG_TAG, 'mkdir update dir failed: %{public}s', JSON.stringify(e));
    }
    const dest = `${dir}/OnkyoUnit01-update.hap`;
    const config: request.DownloadConfig = {
      url: downloadUrl,
      filePath: dest,
      enableMetered: true,
      enableRoaming: true,
    };
    const task = await request.downloadFile(this.context, config);
    return new Promise<string>((resolve, reject) => {
      task.on('progress', (received: number, total: number) => {
        if (total > 0) {
          onProgress(Math.min(100, Math.round((received / total) * 100)));
        }
      });
      task.on('complete', () => resolve(dest));
      task.on('fail', (code: number) => reject(new Error(`安装包下载失败（${code}）`)));
    });
  }

  /** 拉起系统浏览器打开 Release 页面（三方应用内无法直接拉起系统安装器时的回退入口）。 */
  openReleasePage(url: string): void {
    if (!this.context || !url) {
      return;
    }
    try {
      this.context.startAbility({ action: 'ohos.want.action.viewData', uri: url });
    } catch {
      // 无浏览器可拉起时静默忽略，用户可手动访问地址。
    }
  }
}
