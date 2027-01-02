import { webview } from '@kit.ArkWeb';
import { bundleManager, common } from '@kit.AbilityKit';
import { AppSettings, PluginRecord, ThemeId, ThemePalette } from '../model/Types';
import { isDarkTheme, THEME_LIST } from '../theme/Themes';
import { PluginManager } from '../service/plugins/PluginManager';
import { JsSandboxService, SandboxTestResult } from '../service/plugins/JsSandboxService';
import { LxEngine } from '../service/plugins/LxEngine';
import { searchMscdTracks } from '../service/MscdService';
import { UpdateService, UpdateInfo } from '../service/UpdateService';
import { AppIcon } from './AppIcon';

// 主题选择分组：当前自选 / 浅色偏好 / 深色偏好。
type ThemePickKind = 'current' | 'light' | 'dark';

/** 将 #RRGGBB 转为 #AARRGGBB，用于半透明主题光带。 */
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return hex;
  }
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
  const ah = a.toString(16).padStart(2, '0').toUpperCase();
  return `#${ah}${clean.toUpperCase()}`;
}

interface ApiPreset {
  id: string;
  label: string;
  base: string;
  model: string;
  url: string;
  hint: string;
}

// 语音转写服务商：均走 OpenAI 兼容 /audio/transcriptions（硅基无逐句时间戳）。
const ASR_PRESETS: ApiPreset[] = [
  {
    id: 'groq',
    label: 'Groq（海外·时间轴精确）',
    base: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
    url: 'https://console.groq.com/keys',
    hint: '免费层无需信用卡，约每天 8 小时音频、单文件 25MB；识别结果带逐句时间轴，可逐句高亮。',
  },
  {
    id: 'siliconflow',
    label: '硅基流动（国内·免费）',
    base: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/SenseVoiceSmall',
    url: 'https://cloud.siliconflow.cn/account/ak',
    hint: '国内直连、SenseVoiceSmall 免费；接口只返回整段文字，字幕时间按句均分估算。',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容',
    base: '',
    model: '',
    url: '',
    hint: '任何兼容 /audio/transcriptions 的服务（如自建 Whisper、其他网关），自行填写 Base URL、模型与 Key。',
  },
];

// 字幕翻译引擎：MyMemory 免费免 Key；其余走 OpenAI 兼容 /chat/completions。
const TRANSLATE_PRESETS: ApiPreset[] = [
  {
    id: 'mymemory',
    label: '免费 MyMemory（无需 Key）',
    base: '',
    model: '',
    url: '',
    hint: '免费但较慢、单次有长度限制；若自定义翻译失败会自动回退到它。',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek（国内·推荐）',
    base: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    url: 'https://platform.deepseek.com/api_keys',
    hint: '文本翻译质量较好、国内直连；按 token 计费，需在 DeepSeek 平台充值后创建 Key。',
  },
  {
    id: 'doubao',
    label: '豆包 / 火山方舟',
    base: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-2-0-lite-260428',
    url: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
    hint: '使用火山方舟 API Key；模型可填模型 ID 或 ep- 开头的接入点 ID，需先在方舟控制台开通对应模型。',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容',
    base: '',
    model: '',
    url: '',
    hint: '兼容 /chat/completions 的任意网关，自行填写 Base URL、模型与 Key。',
  },
];

@Component
export struct SettingsSheet {
  @Prop theme: ThemePalette;
  @Prop settings: AppSettings;

  onClose: () => void = () => {};
  onSaveSettings: (next: AppSettings) => void = () => {};

  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @StorageProp('systemDark') systemDark: boolean = false;
  @State metingUrl: string = '';
  @State neteaseUrl: string = '';
  @State asrKey: string = '';
  @State asrProvider: string = 'groq';
  @State asrBaseUrl: string = '';
  @State asrModel: string = '';
  @State translateProvider: string = 'mymemory';
  @State translateKey: string = '';
  @State translateBaseUrl: string = '';
  @State translateModel: string = '';
  @State piKey: string = '';
  @State piSecret: string = '';
  @State quality: number = 320;
  @State savedTip: string = '';
  @State pluginRecords: PluginRecord[] = [];
  @State sandboxBusy: boolean = false;
  @State sandboxResult: SandboxTestResult | null = null;
  @State lxBusy: boolean = false;
  @State lxResult: string = '';
  @State lxResolveBusy: boolean = false;
  @State lxResolveResult: string = '';
  // 版本号从包信息动态读取，避免发版后设置页文字漏改；读取失败时回退空串。
  @State appVersion: string = '';
  // 应用内更新：检查中 / 下载进度 / 最新版本信息 / 状态提示。
  @State updateBusy: boolean = false;
  @State downloadBusy: boolean = false;
  @State updateProgress: number = 0;
  @State updateInfo: UpdateInfo | null = null;
  @State updateTip: string = '';
  private webController: webview.WebviewController = new webview.WebviewController();
  private jsBridge = JsSandboxService.getInstance().getBridge();

  aboutToAppear(): void {
    try {
      const info = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      this.appVersion = info.versionName || '';
    } catch {
      this.appVersion = '';
    }
    this.metingUrl = this.settings.mscdMetingBaseUrl;
    this.neteaseUrl = this.settings.mscdNeteaseBaseUrl;
    this.asrKey = this.settings.asrApiKey;
    this.asrProvider = this.settings.asrProvider || 'groq';
    this.asrBaseUrl = this.settings.asrBaseUrl || '';
    this.asrModel = this.settings.asrModel || '';
    this.translateProvider = this.settings.translateProvider || 'mymemory';
    this.translateKey = this.settings.translateApiKey || '';
    this.translateBaseUrl = this.settings.translateBaseUrl || '';
    this.translateModel = this.settings.translateModel || '';
    this.piKey = this.settings.podcastIndexApiKey;
    this.piSecret = this.settings.podcastIndexApiSecret;
    this.quality = this.settings.mscdQuality;
    this.refreshPlugins();
    JsSandboxService.getInstance().attach(this.webController);
    if (this.settings.autoCheckUpdate) {
      void this.checkUpdate();
    }
  }

  private async runSandboxTest(): Promise<void> {
    if (this.sandboxBusy) {
      return;
    }
    this.sandboxBusy = true;
    this.sandboxResult = null;
    try {
      this.sandboxResult = await JsSandboxService.getInstance().selfTest();
    } finally {
      this.sandboxBusy = false;
    }
  }

  private sandboxSummary(): string {
    const r = this.sandboxResult;
    if (!r) {
      return '';
    }
    const lines: string[] = [];
    lines.push(`WebView：${r.webLoaded ? '已加载' : '未加载'}`);
    lines.push(`同步桥 ping：${r.pingOk ? '成功' : '失败'}（${r.pingMs}ms）`);
    lines.push(`异步 HTTP 桥：${r.httpOk ? '成功' : '失败'} HTTP ${r.httpStatus}（${r.httpMs}ms）`);
    if (r.httpPreview) {
      lines.push(`响应预览：${r.httpPreview}`);
    }
    if (r.error) {
      lines.push(`错误：${r.error}`);
    }
    return lines.join('\n');
  }

  private sandboxAllOk(): boolean {
    const r = this.sandboxResult;
    return !!r && r.webLoaded && r.pingOk && r.httpOk;
  }

  private pluginKindLabel(r: PluginRecord): string {
    if (r.bundledFile !== undefined) {
      return r.engineReady ? 'LX 脚本 · 已加载' : 'LX 脚本 · 待加载';
    }
    if (r.isBuiltin) {
      return '内置音源';
    }
    return r.engineReady ? '扩展音源' : '扩展音源 · 引擎待加载';
  }

  private pluginKindColor(r: PluginRecord): ResourceColor {
    if (!r.isBuiltin && r.engineReady === false && r.bundledFile === undefined) {
      return this.theme.danger;
    }
    return this.theme.textMuted;
  }

  // 加载第一个启用的 LX 预置脚本，验证 rawfile 读取、桥注入、脚本执行与 inited 上报。
  private async runLxTest(): Promise<void> {
    if (this.lxBusy) {
      return;
    }
    this.lxBusy = true;
    this.lxResult = '';
    try {
      const pm = PluginManager.getInstance();
      const all = pm.listAll();
      let target: PluginRecord | null = null;
      for (let i = 0; i < all.length; i++) {
        const r = all[i];
        if (r.enabled && (r.bundledFile !== undefined || !r.isBuiltin)) {
          target = r;
          break;
        }
      }
      if (target === null) {
        this.lxResult = '没有启用的 LX 音源';
        return;
      }
      const t: PluginRecord = target;
      const code: string = await pm.loadLxCode(t);
      if (code.length === 0) {
        this.lxResult = `${t.name}：脚本读取失败（rawfile 或导入代码为空）`;
        return;
      }
      const engine = LxEngine.getInstance();
      const sources = await engine.loadScript(t.id, code, {
        name: t.name,
        version: t.version,
        author: '',
        description: '',
      });
      if (sources === null) {
        this.lxResult = `${t.name}：脚本已执行，但 3s 内未上报 inited。${engine.getLastError()}`;
        return;
      }
      const plats: string[] = [];
      if (sources.tx !== undefined) {
        plats.push('tx');
      }
      if (sources.wy !== undefined) {
        plats.push('wy');
      }
      if (sources.mg !== undefined) {
        plats.push('mg');
      }
      if (sources.kw !== undefined) {
        plats.push('kw');
      }
      if (sources.kg !== undefined) {
        plats.push('kg');
      }
      const qualities: string[] = [];
      const wy = sources.wy;
      if (wy !== undefined && wy.qualitys !== undefined) {
        for (let i = 0; i < wy.qualitys.length; i++) {
          qualities.push(wy.qualitys[i]);
        }
      }
      pm.markEngineReady(t.id);
      this.refreshPlugins();
      this.lxResult = `已加载 ${t.name}；平台：${plats.length > 0 ? plats.join('/') : '未声明'}；音质：${qualities.length > 0 ? qualities.join(',') : '默认'}`;
    } catch (e) {
      this.lxResult = `加载异常：${String(e)}`;
    } finally {
      this.lxBusy = false;
    }
  }

  // 取流自检：搜一首版权歌，只走优先级最高的启用 LX 源，验证 musicUrl 事件与原生 HTTP 桥。
  private async runLxResolveTest(): Promise<void> {
    if (this.lxResolveBusy) {
      return;
    }
    this.lxResolveBusy = true;
    this.lxResolveResult = '';
    try {
      const tracks = await searchMscdTracks('晴天', this.settings, 1, 0);
      if (tracks.length === 0) {
        this.lxResolveResult = '搜索「晴天」无结果';
        return;
      }
      const t = tracks[0];
      if (!t) {
        this.lxResolveResult = '搜索结果为空';
        return;
      }
      const url: string | null =
        await PluginManager.getInstance().resolveLxFallback(t, this.settings, 1);
      if (url !== null && url.length > 0) {
        this.lxResolveResult =
          `取流成功：${t.title} - ${t.artist}\n${url.substring(0, 180)}`;
      } else {
        this.lxResolveResult =
          `取流失败：${t.title}（id=${t.id}）。${LxEngine.getInstance().getLastError()}`;
      }
    } catch (e) {
      this.lxResolveResult = `取流异常：${String(e)}`;
    } finally {
      this.lxResolveBusy = false;
    }
  }

  private refreshPlugins(): void {
    this.pluginRecords = PluginManager.getInstance().listAll();
  }

  private togglePlugin(id: string, enabled: boolean): void {
    PluginManager.getInstance().setEnabled(id, enabled);
    this.refreshPlugins();
  }

  private movePlugin(id: string, direction: 'up' | 'down'): void {
    PluginManager.getInstance().movePriority(id, direction);
    this.refreshPlugins();
  }

  // 以当前设置为底构造完整对象，避免新增字段时漏传。
  private baseSettings(): AppSettings {
    return {
      themeId: this.settings.themeId,
      followSystemDark: this.settings.followSystemDark,
      lightThemeId: this.settings.lightThemeId,
      darkThemeId: this.settings.darkThemeId,
      repeatMode: this.settings.repeatMode,
      mscdSiteUrl: this.settings.mscdSiteUrl,
      mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
      mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
      mscdQuality: this.settings.mscdQuality,
      asrApiKey: this.settings.asrApiKey,
      asrBaseUrl: this.settings.asrBaseUrl,
      asrModel: this.settings.asrModel,
      asrProvider: this.settings.asrProvider,
      translateProvider: this.settings.translateProvider,
      translateApiKey: this.settings.translateApiKey,
      translateBaseUrl: this.settings.translateBaseUrl,
      translateModel: this.settings.translateModel,
      subtitleDisplayMode: this.settings.subtitleDisplayMode,
      playbackRate: this.settings.playbackRate,
      autoCheckUpdate: this.settings.autoCheckUpdate,
      podcastIndexApiKey: this.settings.podcastIndexApiKey,
      podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
    };
  }

  // kind=current：关闭跟随系统时的单一自选；light/dark：跟随模式下的浅/深偏好。
  private pickTheme(id: ThemeId, kind: ThemePickKind): void {
    const next: AppSettings = this.baseSettings();
    if (kind === 'light') {
      next.lightThemeId = id;
      if (!this.systemDark) {
        next.themeId = id;
      }
    } else if (kind === 'dark') {
      next.darkThemeId = id;
      if (this.systemDark) {
        next.themeId = id;
      }
    } else {
      next.themeId = id;
    }
    this.onSaveSettings(next);
  }

  private toggleFollowSystem(on: boolean): void {
    const next: AppSettings = this.baseSettings();
    next.followSystemDark = on;
    if (on) {
      // 开启瞬间：若当前主题与系统同深浅，把它记为该深浅的偏好，避免跳回默认；
      // 否则对齐到已保存的对应偏好。themeId 始终同步为当前生效主题。
      if (this.systemDark) {
        if (isDarkTheme(next.themeId)) {
          next.darkThemeId = next.themeId;
        }
        next.themeId = next.darkThemeId;
      } else {
        if (!isDarkTheme(next.themeId)) {
          next.lightThemeId = next.themeId;
        }
        next.themeId = next.lightThemeId;
      }
    }
    this.onSaveSettings(next);
  }

  private saveConfig(): void {
    const next: AppSettings = this.baseSettings();
    next.mscdMetingBaseUrl = this.metingUrl.trim() || 'https://api.qijieya.cn/meting/';
    next.mscdNeteaseBaseUrl = this.neteaseUrl.trim() || 'https://zm.wwoyun.cn/';
    next.mscdQuality = this.quality;
    next.asrApiKey = this.asrKey.trim();
    next.asrProvider = this.asrProvider;
    next.asrBaseUrl = this.asrBaseUrl.trim();
    next.asrModel = this.asrModel.trim();
    next.translateProvider = this.translateProvider;
    next.translateApiKey = this.translateKey.trim();
    next.translateBaseUrl = this.translateBaseUrl.trim();
    next.translateModel = this.translateModel.trim();
    next.podcastIndexApiKey = this.piKey.trim();
    next.podcastIndexApiSecret = this.piSecret.trim();
    this.onSaveSettings(next);
    this.savedTip = '设置已保存';
  }

  private pickAsr(id: string): void {
    this.asrProvider = id;
    const preset = ASR_PRESETS.find((p: ApiPreset): boolean => p.id === id);
    if (preset && id !== 'custom') {
      this.asrBaseUrl = preset.base;
      this.asrModel = preset.model;
    }
  }

  private pickTranslate(id: string): void {
    this.translateProvider = id;
    const preset = TRANSLATE_PRESETS.find((p: ApiPreset): boolean => p.id === id);
    if (preset && id !== 'mymemory' && id !== 'custom') {
      this.translateBaseUrl = preset.base;
      this.translateModel = preset.model;
    }
  }

  private currentAsrPreset(): ApiPreset {
    const found = ASR_PRESETS.find((p: ApiPreset): boolean => p.id === this.asrProvider);
    return found ?? ASR_PRESETS[ASR_PRESETS.length - 1];
  }

  private currentTranslatePreset(): ApiPreset {
    const found = TRANSLATE_PRESETS.find((p: ApiPreset): boolean => p.id === this.translateProvider);
    return found ?? TRANSLATE_PRESETS[0];
  }

  private openOfficial(url: string): void {
    if (!url) {
      return;
    }
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext;
      ctx.startAbility({ action: 'ohos.want.action.viewData', uri: url });
    } catch {
      // 无法拉起浏览器时静默忽略，用户可手动复制网址。
    }
  }

  private async checkUpdate(): Promise<void> {
    if (this.updateBusy || this.downloadBusy) {
      return;
    }
    this.updateBusy = true;
    this.updateTip = '';
    try {
      const info = await UpdateService.getInstance().checkForUpdate();
      this.updateInfo = info;
      this.updateTip = info.hasUpdate
        ? `发现新版本 v${info.latestVersion}`
        : `当前已是最新版本 v${info.currentVersion}`;
    } catch {
      this.updateTip = '检查更新失败，请稍后重试';
    } finally {
      this.updateBusy = false;
    }
  }

  private async downloadUpdate(): Promise<void> {
    const info = this.updateInfo;
    if (!info || !info.hasUpdate || this.downloadBusy) {
      return;
    }
    if (!info.downloadUrl) {
      UpdateService.getInstance().openReleasePage(info.releaseUrl);
      return;
    }
    this.downloadBusy = true;
    this.updateProgress = 0;
    this.updateTip = '正在下载安装包…';
    try {
      await UpdateService.getInstance().downloadHap(info.downloadUrl, (pct: number) => {
        this.updateProgress = pct;
      });
      this.updateTip = '安装包已下载；受系统限制需在 Release 页手动安装';
      UpdateService.getInstance().openReleasePage(info.releaseUrl);
    } catch {
      this.updateTip = '下载失败，请前往 Release 页获取安装包';
    } finally {
      this.downloadBusy = false;
    }
  }

  private toggleAutoCheckUpdate(on: boolean): void {
    const next: AppSettings = this.baseSettings();
    next.autoCheckUpdate = on;
    this.onSaveSettings(next);
  }

  private updateButtonLabel(): string {
    if (this.updateBusy) {
      return '检查中…';
    }
    if (this.downloadBusy) {
      return `下载中 ${this.updateProgress}%`;
    }
    if (this.updateInfo && this.updateInfo.hasUpdate) {
      return `下载新版本 v${this.updateInfo.latestVersion}`;
    }
    return '检查更新';
  }

  // 直接读取对应分组的选中 id，避免嵌套 @Builder 按值传布尔导致 ForEach 行不刷新。
  private isThemeSelected(id: ThemeId, kind: ThemePickKind): boolean {
    if (kind === 'light') {
      return id === this.settings.lightThemeId;
    }
    if (kind === 'dark') {
      return id === this.settings.darkThemeId;
    }
    return id === this.settings.themeId;
  }

  @Builder
  themeRow(item: ThemePalette, kind: ThemePickKind) {
    Row({ space: 12 }) {
      Row({ space: 4 }) {
        ForEach(item.swatches, (hex: string) => {
          Circle({ width: 14, height: 14 }).fill(hex)
        })
      }
      Column({ space: 2 }) {
        Text(item.name)
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.theme.textPrimary)
        Text(item.subtitle)
          .fontSize(11)
          .fontColor(this.theme.textSecondary)
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)

      Row({ space: 3 }) {
        if (this.isThemeSelected(item.id, kind)) {
          AppIcon({ iconResource: $r('app.media.ic_check'), iconSize: 13, iconColor: this.theme.primary })
        }
        Text(this.isThemeSelected(item.id, kind) ? '当前' : '选择')
          .fontSize(12)
          .fontColor(this.isThemeSelected(item.id, kind) ? this.theme.primary : this.theme.textMuted)
      }
    }
    .width('100%')
    .padding(12)
    .backgroundColor(this.isThemeSelected(item.id, kind) ? this.theme.primarySoft : this.theme.surfaceSoft)
    .borderRadius(14)
    .border({
      width: 1,
      color: this.isThemeSelected(item.id, kind) ? this.theme.primary : this.theme.border,
    })
    .onClick(() => this.pickTheme(item.id, kind))
  }

  @Builder
  themeGroup(title: string, wantDark: boolean, allThemes: boolean, kind: ThemePickKind) {
    Column({ space: 8 }) {
      Text(title)
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.theme.textSecondary)
        .width('100%')

      Column({ space: 8 }) {
        ForEach(
          allThemes ? THEME_LIST : THEME_LIST.filter((t: ThemePalette) => t.isDark === wantDark),
          (item: ThemePalette) => {
            this.themeRow(item, kind)
          },
          (item: ThemePalette) => item.id + (this.isThemeSelected(item.id, kind) ? '_on' : '_off')
        )
      }
      .width('100%')
      .padding(12)
      .backgroundColor(this.theme.surface)
      .borderRadius(this.theme.radiusCard)
      .border({ width: 1, color: this.theme.border })
    }
    .width('100%')
  }

  build() {
    Column() {
      // 常驻隐藏 WebView：JS/LX 音源脚本沙箱（最小往返验证阶段）。
      Web({ src: 'about:blank', controller: this.webController })
        .width(1)
        .height(1)
        .opacity(0)
        .javaScriptProxy({
          object: this.jsBridge,
          name: 'nativeBridge',
          methodList: ['ping', 'httpGet', 'report'],
          controller: this.webController,
        })
        .onPageEnd(() => {
          JsSandboxService.getInstance().markPageLoaded();
        })

      Stack({ alignContent: Alignment.Center }) {
        Row() {
          Row({ space: 4 }) {
            AppIcon({ iconResource: $r('app.media.ic_back'), iconSize: 18, iconColor: this.theme.primary })
            Text('返回')
              .fontSize(14)
              .fontColor(this.theme.primary)
          }
          .padding({ left: 12, right: 14, top: 8, bottom: 8 })
          .borderRadius(this.theme.radiusPill)
          .backdropBlur(18)
          .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.72 : 0.86))
          .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.65) })
          .onClick(() => this.onClose())
          Blank()
          Text(this.appVersion ? `v${this.appVersion}` : '')
            .fontSize(11.5)
            .fontColor(this.theme.textMuted)
        }
        .width('100%')
        Text('设置与风格')
          .fontSize(16)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.theme.textPrimary)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12 + this.safeTopVp, bottom: 10 })

      Scroll() {
        Column({ space: 14 }) {
          // 1. 界面风格：跟随系统开关 + 浅/深分别配置，或关闭时的单一自选。
          Text('界面风格')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Row({ space: 12 }) {
            Column({ space: 3 }) {
              Text('跟随系统深浅')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.textPrimary)
              Text('开启后浅色、深色可分别选择主题，并随系统自动切换')
                .fontSize(11.5)
                .fontColor(this.theme.textSecondary)
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Start)

            Toggle({ type: ToggleType.Switch, isOn: this.settings.followSystemDark })
              .selectedColor(this.theme.primary)
              .onChange((on: boolean) => this.toggleFollowSystem(on))
          }
          .width('100%')
          .padding(12)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          if (this.settings.followSystemDark) {
            Row({ space: 6 }) {
              Circle({ width: 7, height: 7 }).fill(this.theme.primary)
              Text(this.systemDark ? '当前为深色模式，正在使用深色主题' : '当前为浅色模式，正在使用浅色主题')
                .fontSize(11.5)
                .fontColor(this.theme.textSecondary)
            }
            .width('100%')

            this.themeGroup('浅色主题', false, false, 'light')
            this.themeGroup('深色主题', true, false, 'dark')
          } else {
            this.themeGroup('当前自选主题', false, true, 'current')
          }

          // 1.5 音源管理（优先级 / 开关 / 排序）
          Text('音源管理')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 4 }) {
            Text('按从上到下的优先级搜索与解析；关闭后该音源不参与搜索和播放。Jamendo、Internet Archive 为海外源，需可访问外网，搜索转圈时可先关闭。JS/LX 扩展音源引擎接入中。')
              .fontSize(11.5)
              .fontColor(this.theme.textMuted)
              .width('100%')
              .margin({ bottom: 6 })

            ForEach(this.pluginRecords, (r: PluginRecord, index: number) => {
              Row({ space: 6 }) {
                Column({ space: 2 }) {
                  Row({ space: 6 }) {
                    Text(r.name)
                      .fontSize(13)
                      .fontWeight(FontWeight.Medium)
                      .fontColor(this.theme.textPrimary)
                      .maxLines(1)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                    Text(`v${r.version}`)
                      .fontSize(10.5)
                      .fontColor(this.theme.textMuted)
                  }
                  .width('100%')

                  Text(this.pluginKindLabel(r))
                    .fontSize(10.5)
                    .fontColor(this.pluginKindColor(r))
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)

                Row() {
                  AppIcon({ iconResource: $r('app.media.ic_chevron_up'), iconSize: 18, iconColor: index === 0 ? this.theme.textMuted : this.theme.textSecondary })
                }
                .width(30)
                .height(30)
                .justifyContent(FlexAlign.Center)
                .onClick(() => {
                  if (index > 0) {
                    this.movePlugin(r.id, 'up');
                  }
                })

                Row() {
                  AppIcon({ iconResource: $r('app.media.ic_chevron_down'), iconSize: 18, iconColor: index === this.pluginRecords.length - 1 ? this.theme.textMuted : this.theme.textSecondary })
                }
                .width(30)
                .height(30)
                .justifyContent(FlexAlign.Center)
                .onClick(() => {
                  if (index < this.pluginRecords.length - 1) {
                    this.movePlugin(r.id, 'down');
                  }
                })

                Toggle({ type: ToggleType.Switch, isOn: r.enabled })
                  .selectedColor(this.theme.primary)
                  .scale({ x: 0.82, y: 0.82 })
                  .onChange((on: boolean) => {
                    this.togglePlugin(r.id, on);
                  })
              }
              .width('100%')
              .padding({ top: 8, bottom: 8 })
              .border({
                width: { bottom: index === this.pluginRecords.length - 1 ? 0 : 1 },
                color: this.theme.border,
              })
            }, (r: PluginRecord) => r.id)

            Row({ space: 8 }) {
              Button(this.sandboxBusy ? '检测中…' : 'JS 沙箱自检')
                .height(32)
                .padding({ left: 14, right: 14 })
                .fontSize(12)
                .fontColor(this.theme.primary)
                .backgroundColor(this.theme.primarySoft)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => {
                  void this.runSandboxTest();
                })
              Button(this.lxBusy ? '加载中…' : 'LX 加载测试')
                .height(32)
                .padding({ left: 14, right: 14 })
                .fontSize(12)
                .fontColor(this.theme.primary)
                .backgroundColor(this.theme.primarySoft)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => {
                  void this.runLxTest();
                })
            }
            .width('100%')
            .margin({ top: 8 })

            Row({ space: 8 }) {
              Button(this.lxResolveBusy ? '取流中…' : 'LX 取流测试（晴天）')
                .height(32)
                .padding({ left: 14, right: 14 })
                .fontSize(12)
                .fontColor(this.theme.primary)
                .backgroundColor(this.theme.primarySoft)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => {
                  void this.runLxResolveTest();
                })
            }
            .width('100%')
            .margin({ top: 8 })

            if (this.sandboxResult) {
              Text(this.sandboxSummary())
                .fontSize(11.5)
                .lineHeight(17)
                .fontColor(this.sandboxAllOk() ? this.theme.success : this.theme.danger)
                .width('100%')
                .margin({ top: 8 })
            }

            if (this.lxResult.length > 0) {
              Text(this.lxResult)
                .fontSize(11.5)
                .lineHeight(17)
                .fontColor(this.theme.textSecondary)
                .width('100%')
                .margin({ top: 8 })
            }

            if (this.lxResolveResult.length > 0) {
              Text(this.lxResolveResult)
                .fontSize(11.5)
                .lineHeight(17)
                .fontColor(this.theme.textSecondary)
                .width('100%')
                .margin({ top: 8 })
            }
          }
          .padding(14)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          // 2. MSCD & Quality Settings
          Text('MSCD 音源与音质设置')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 10 }) {
            Text('Meting 音频/歌词接口')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ text: this.metingUrl })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.metingUrl = v;
              })

            Text('搜索接口（Netease API）')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ text: this.neteaseUrl })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.neteaseUrl = v;
              })

            Row({ space: 8 }) {
              ForEach([128, 192, 320, 2000], (br: number) => {
                Text(br === 2000 ? '无损' : `${br}k`)
                  .fontSize(12)
                  .fontColor(this.quality === br ? this.theme.textOnPrimary : this.theme.textSecondary)
                  .backgroundColor(this.quality === br ? this.theme.primary : this.theme.surfaceSoft)
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(this.theme.radiusPill)
                  .onClick(() => {
                    this.quality = br;
                  })
              })
            }
            .width('100%')

            Text('语音转写（播客逐句字幕）')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')

            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach(ASR_PRESETS, (p: ApiPreset) => {
                Text(p.label)
                  .fontSize(12)
                  .fontColor(this.asrProvider === p.id ? this.theme.textOnPrimary : this.theme.textSecondary)
                  .backgroundColor(this.asrProvider === p.id ? this.theme.primary : this.theme.surfaceSoft)
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(this.theme.radiusPill)
                  .margin({ right: 8, bottom: 8 })
                  .onClick(() => this.pickAsr(p.id))
              }, (p: ApiPreset) => p.id)
            }
            .width('100%')

            Row() {
              Text('API Key')
                .fontSize(12)
                .fontColor(this.theme.textSecondary)
                .layoutWeight(1)
              Text(this.asrKey.trim().length > 0 ? '已配置' : '未配置')
                .fontSize(11)
                .fontColor(this.asrKey.trim().length > 0 ? '#2FA866' : this.theme.textMuted)
            }
            .width('100%')

            TextInput({ placeholder: '粘贴 API Key（仅保存在本机）', text: this.asrKey })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.asrKey = v;
              })

            Text('Base URL')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: 'https://.../v1', text: this.asrBaseUrl })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.asrBaseUrl = v;
              })

            Text('模型')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: '模型名称', text: this.asrModel })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.asrModel = v;
              })

            if (this.currentAsrPreset().url.length > 0) {
              Text('前往官网登录并创建 Key →')
                .fontSize(12)
                .fontColor(this.theme.primary)
                .onClick(() => this.openOfficial(this.currentAsrPreset().url))
            }

            Text(this.currentAsrPreset().hint)
              .fontSize(11)
              .fontColor(this.theme.textMuted)
              .width('100%')
              .lineHeight(16)

            Text('字幕翻译引擎')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
              .margin({ top: 4 })

            Flex({ wrap: FlexWrap.Wrap }) {
              ForEach(TRANSLATE_PRESETS, (p: ApiPreset) => {
                Text(p.label)
                  .fontSize(12)
                  .fontColor(this.translateProvider === p.id ? this.theme.textOnPrimary : this.theme.textSecondary)
                  .backgroundColor(this.translateProvider === p.id ? this.theme.primary : this.theme.surfaceSoft)
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(this.theme.radiusPill)
                  .margin({ right: 8, bottom: 8 })
                  .onClick(() => this.pickTranslate(p.id))
              }, (p: ApiPreset) => p.id)
            }
            .width('100%')

            if (this.translateProvider !== 'mymemory') {
              Row() {
                Text('翻译 API Key')
                  .fontSize(12)
                  .fontColor(this.theme.textSecondary)
                  .layoutWeight(1)
                Text(this.translateKey.trim().length > 0 ? '已配置' : '未配置')
                  .fontSize(11)
                  .fontColor(this.translateKey.trim().length > 0 ? '#2FA866' : this.theme.textMuted)
              }
              .width('100%')

              TextInput({ placeholder: '粘贴翻译服务 API Key', text: this.translateKey })
                .height(40)
                .fontSize(13)
                .fontColor(this.theme.textPrimary)
                .backgroundColor(this.theme.surfaceSoft)
                .onChange((v: string) => {
                  this.translateKey = v;
                })

              Text('Base URL')
                .fontSize(12)
                .fontColor(this.theme.textSecondary)
                .width('100%')
              TextInput({ placeholder: 'https://.../v1', text: this.translateBaseUrl })
                .height(40)
                .fontSize(13)
                .fontColor(this.theme.textPrimary)
                .backgroundColor(this.theme.surfaceSoft)
                .onChange((v: string) => {
                  this.translateBaseUrl = v;
                })

              Text('模型')
                .fontSize(12)
                .fontColor(this.theme.textSecondary)
                .width('100%')
              TextInput({ placeholder: '模型 ID 或 ep- 接入点', text: this.translateModel })
                .height(40)
                .fontSize(13)
                .fontColor(this.theme.textPrimary)
                .backgroundColor(this.theme.surfaceSoft)
                .onChange((v: string) => {
                  this.translateModel = v;
                })

              if (this.currentTranslatePreset().url.length > 0) {
                Text('前往官网登录并创建 Key →')
                  .fontSize(12)
                  .fontColor(this.theme.primary)
                  .onClick(() => this.openOfficial(this.currentTranslatePreset().url))
              }
            }

            Text(this.currentTranslatePreset().hint)
              .fontSize(11)
              .fontColor(this.theme.textMuted)
              .width('100%')
              .lineHeight(16)

          }
          .padding(14)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          // 3. Podcast Index 目录源（Apple 搜索无需密钥）
          Text('播客目录 · Podcast Index')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 10 }) {
            Text('Apple Podcasts 搜索无需密钥；Podcast Index 需在 podcastindex.org 免费申请 API Key 与 Secret，填写后在「播客库」搜索时自动聚合。')
              .fontSize(11.5)
              .fontColor(this.theme.textMuted)
              .width('100%')

            Text('API Key')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: 'Podcast Index API Key', text: this.piKey })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.piKey = v;
              })

            Text('API Secret')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: 'Podcast Index API Secret', text: this.piSecret })
              .type(InputType.Password)
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.piSecret = v;
              })
          }
          .padding(14)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          // 4. 关于与更新：自动检查开关 + 手动检查/下载。
          Text('关于与更新')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Row({ space: 12 }) {
            Column({ space: 3 }) {
              Text('启动时自动检查更新')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.textPrimary)
              Text('有新版本时在设置页给出提示')
                .fontSize(11.5)
                .fontColor(this.theme.textSecondary)
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Start)

            Toggle({ type: ToggleType.Switch, isOn: this.settings.autoCheckUpdate })
              .selectedColor(this.theme.primary)
              .onChange((on: boolean) => this.toggleAutoCheckUpdate(on))
          }
          .width('100%')
          .padding(12)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          Row({ space: 10 }) {
            Button(this.updateButtonLabel())
              .layoutWeight(1)
              .height(42)
              .borderRadius(this.theme.radiusPill)
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .fontSize(13.5)
              .enabled(!this.updateBusy && !this.downloadBusy)
              .onClick(() => {
                if (this.updateInfo && this.updateInfo.hasUpdate) {
                  void this.downloadUpdate();
                } else {
                  void this.checkUpdate();
                }
              })

            Button('Release 页面')
              .height(42)
              .borderRadius(this.theme.radiusPill)
              .backgroundColor(this.theme.surfaceSoft)
              .fontColor(this.theme.textPrimary)
              .fontSize(13.5)
              .onClick(() => {
                const info = this.updateInfo;
                this.openOfficial(info?.releaseUrl || `https://github.com/guresu-kakaka/mymusic/releases`);
              })
          }
          .width('100%')

          if (this.updateTip) {
            Text(this.updateTip)
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
          }

          if (this.updateInfo?.releaseNotes) {
            Text(this.updateInfo.releaseNotes)
              .fontSize(11.5)
              .fontColor(this.theme.textMuted)
              .width('100%')
              .padding(12)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(this.theme.radiusCard)
          }
        }
        .padding({ left: 16, right: 16, top: 16, bottom: 28 })
      }
      .layoutWeight(1)
      .clip(true)

      // 固定底部玻璃操作栏（系统沉浸光感仅对 Tabs 底栏/标题栏/弹窗等生效，自定义底栏使用同规格毛玻璃）
      Column({ space: 6 }) {
        Button('保存设置')
          .width('100%')
          .height(44)
          .borderRadius(this.theme.radiusPill)
          .backgroundColor(this.theme.primary)
          .fontColor(this.theme.textOnPrimary)
          .onClick(() => this.saveConfig())

        if (this.savedTip) {
          Text(this.savedTip)
            .fontSize(12)
            .fontColor(this.theme.success)
        }
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 10, bottom: 10 + this.safeBottomVp })
      .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
        colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
        adaptiveColor: AdaptiveColor.AVERAGE,
        scale: 1.0,
      })
      .linearGradient({
        direction: GradientDirection.Top,
        colors: [
          [withAlpha(this.theme.primary, 0.20), 0.0],
          [withAlpha(this.theme.primarySoft, 0.12), 0.35],
          [withAlpha(this.theme.surface, 0.78), 1.0],
        ],
      })
      .border({ width: { top: 1 }, color: withAlpha(this.theme.primary, 0.25) })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.theme.bgBase)
  }
}
