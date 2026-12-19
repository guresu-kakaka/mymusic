import { i18n } from '../service/I18n';
import { webview } from '@kit.ArkWeb';
import { bundleManager, common } from '@kit.AbilityKit';
import { AppSettings, PluginRecord, ThemeId, ThemePalette } from '../model/Types';
import { isDarkTheme, THEME_LIST } from '../theme/Themes';
import { PluginManager } from '../service/plugins/PluginManager';
import { JsSandboxService, SandboxTestResult } from '../service/plugins/JsSandboxService';
import { LxEngine } from '../service/plugins/LxEngine';
import { searchMscdTracks } from '../service/MscdService';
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
    label: i18n.str($r('app.string.settings_001')),
    base: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
    url: 'https://console.groq.com/keys',
    hint: i18n.str($r('app.string.settings_002')),
  },
  {
    id: 'siliconflow',
    label: i18n.str($r('app.string.settings_003')),
    base: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/SenseVoiceSmall',
    url: 'https://cloud.siliconflow.cn/account/ak',
    hint: i18n.str($r('app.string.settings_004')),
  },
  {
    id: 'custom',
    label: i18n.str($r('app.string.settings_005')),
    base: '',
    model: '',
    url: '',
    hint: i18n.str($r('app.string.settings_006')),
  },
];

// 字幕翻译引擎：MyMemory 免费免 Key；其余走 OpenAI 兼容 /chat/completions。
const TRANSLATE_PRESETS: ApiPreset[] = [
  {
    id: 'mymemory',
    label: i18n.str($r('app.string.settings_007')),
    base: '',
    model: '',
    url: '',
    hint: i18n.str($r('app.string.settings_008')),
  },
  {
    id: 'deepseek',
    label: i18n.str($r('app.string.settings_009')),
    base: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    url: 'https://platform.deepseek.com/api_keys',
    hint: i18n.str($r('app.string.settings_010')),
  },
  {
    id: 'doubao',
    label: i18n.str($r('app.string.settings_011')),
    base: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-2-0-lite-260428',
    url: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
    hint: i18n.str($r('app.string.settings_012')),
  },
  {
    id: 'custom',
    label: i18n.str($r('app.string.settings_005')),
    base: '',
    model: '',
    url: '',
    hint: i18n.str($r('app.string.settings_013')),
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
    lines.push(`WebView：${r.webLoaded ? i18n.str($r('app.string.settings_014')) : i18n.str($r('app.string.settings_015'))}`);
    lines.push(i18n.format($r('app.string.settings_016'), r.pingOk ? i18n.str($r('app.string.settings_017')) : i18n.str($r('app.string.settings_018')), r.pingMs));
    lines.push(i18n.format($r('app.string.settings_019'), r.httpOk ? i18n.str($r('app.string.settings_017')) : i18n.str($r('app.string.settings_018')), r.httpStatus, r.httpMs));
    if (r.httpPreview) {
      lines.push(i18n.format($r('app.string.settings_020'), r.httpPreview));
    }
    if (r.error) {
      lines.push(i18n.format($r('app.string.settings_021'), r.error));
    }
    return lines.join('\n');
  }

  private sandboxAllOk(): boolean {
    const r = this.sandboxResult;
    return !!r && r.webLoaded && r.pingOk && r.httpOk;
  }

  private pluginKindLabel(r: PluginRecord): string {
    if (r.bundledFile !== undefined) {
      return r.engineReady ? i18n.str($r('app.string.settings_022')) : i18n.str($r('app.string.settings_023'));
    }
    if (r.isBuiltin) {
      return i18n.str($r('app.string.settings_024'));
    }
    return r.engineReady ? i18n.str($r('app.string.settings_025')) : i18n.str($r('app.string.settings_026'));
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
        this.lxResult = i18n.str($r('app.string.settings_027'));
        return;
      }
      const t: PluginRecord = target;
      const code: string = await pm.loadLxCode(t);
      if (code.length === 0) {
        this.lxResult = i18n.format($r('app.string.settings_028'), t.name);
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
        this.lxResult = i18n.format($r('app.string.settings_029'), t.name, engine.getLastError());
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
      this.lxResult = i18n.format($r('app.string.settings_030'), t.name, plats.length > 0 ? plats.join('/') : i18n.str($r('app.string.settings_031')), qualities.length > 0 ? qualities.join(',') : i18n.str($r('app.string.settings_032')));
    } catch (e) {
      this.lxResult = i18n.format($r('app.string.settings_033'), String(e));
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
      const tracks = await searchMscdTracks(i18n.str($r('app.string.settings_034')), this.settings, 1, 0);
      if (tracks.length === 0) {
        this.lxResolveResult = i18n.str($r('app.string.settings_035'));
        return;
      }
      const t = tracks[0];
      if (!t) {
        this.lxResolveResult = i18n.str($r('app.string.settings_036'));
        return;
      }
      const url: string | null =
        await PluginManager.getInstance().resolveLxFallback(t, this.settings, 1);
      if (url !== null && url.length > 0) {
        this.lxResolveResult =
          i18n.format($r('app.string.settings_037'), t.title, t.artist, url.substring(0, 180));
      } else {
        this.lxResolveResult =
          i18n.format($r('app.string.settings_038'), t.title, t.id, LxEngine.getInstance().getLastError());
      }
    } catch (e) {
      this.lxResolveResult = i18n.format($r('app.string.settings_039'), String(e));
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
    this.savedTip = i18n.str($r('app.string.settings_040'));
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
        Text(this.isThemeSelected(item.id, kind) ? i18n.str($r('app.string.settings_041')) : i18n.str($r('app.string.settings_042')))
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
            Text(i18n.str($r('app.string.common_003')))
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
        Text(i18n.str($r('app.string.settings_043')))
          .fontSize(16)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.theme.textPrimary)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12 + this.safeTopVp, bottom: 10 })

      Scroll() {
        Column({ space: 14 }) {
          // 1. 界面风格：跟随系统开关 + 浅/深分别配置，或关闭时的单一自选。
          Text(i18n.str($r('app.string.settings_044')))
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Row({ space: 12 }) {
            Column({ space: 3 }) {
              Text(i18n.str($r('app.string.settings_045')))
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.textPrimary)
              Text(i18n.str($r('app.string.settings_046')))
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
              Text(this.systemDark ? i18n.str($r('app.string.settings_047')) : i18n.str($r('app.string.settings_048')))
                .fontSize(11.5)
                .fontColor(this.theme.textSecondary)
            }
            .width('100%')

            this.themeGroup(i18n.str($r('app.string.settings_049')), false, false, 'light')
            this.themeGroup(i18n.str($r('app.string.settings_050')), true, false, 'dark')
          } else {
            this.themeGroup(i18n.str($r('app.string.settings_051')), false, true, 'current')
          }

          // 1.5 音源管理（优先级 / 开关 / 排序）
          Text(i18n.str($r('app.string.settings_052')))
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 4 }) {
            Text(i18n.str($r('app.string.settings_053')))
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
              Button(this.sandboxBusy ? i18n.str($r('app.string.settings_054')) : i18n.str($r('app.string.settings_055')))
                .height(32)
                .padding({ left: 14, right: 14 })
                .fontSize(12)
                .fontColor(this.theme.primary)
                .backgroundColor(this.theme.primarySoft)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => {
                  void this.runSandboxTest();
                })
              Button(this.lxBusy ? i18n.str($r('app.string.settings_056')) : i18n.str($r('app.string.settings_057')))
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
              Button(this.lxResolveBusy ? i18n.str($r('app.string.settings_058')) : i18n.str($r('app.string.settings_059')))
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
          Text(i18n.str($r('app.string.settings_060')))
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 10 }) {
            Text(i18n.str($r('app.string.settings_061')))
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

            Text(i18n.str($r('app.string.settings_062')))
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
                Text(br === 2000 ? i18n.str($r('app.string.settings_063')) : `${br}k`)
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

            Text(i18n.str($r('app.string.settings_064')))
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
              Text(this.asrKey.trim().length > 0 ? i18n.str($r('app.string.settings_065')) : i18n.str($r('app.string.settings_066')))
                .fontSize(11)
                .fontColor(this.asrKey.trim().length > 0 ? '#2FA866' : this.theme.textMuted)
            }
            .width('100%')

            TextInput({ placeholder: i18n.str($r('app.string.settings_067')), text: this.asrKey })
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

            Text(i18n.str($r('app.string.settings_068')))
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: i18n.str($r('app.string.settings_069')), text: this.asrModel })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.asrModel = v;
              })

            if (this.currentAsrPreset().url.length > 0) {
              Text(i18n.str($r('app.string.settings_070')))
                .fontSize(12)
                .fontColor(this.theme.primary)
                .onClick(() => this.openOfficial(this.currentAsrPreset().url))
            }

            Text(this.currentAsrPreset().hint)
              .fontSize(11)
              .fontColor(this.theme.textMuted)
              .width('100%')
              .lineHeight(16)

            Text(i18n.str($r('app.string.settings_071')))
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
                Text(i18n.str($r('app.string.settings_072')))
                  .fontSize(12)
                  .fontColor(this.theme.textSecondary)
                  .layoutWeight(1)
                Text(this.translateKey.trim().length > 0 ? i18n.str($r('app.string.settings_065')) : i18n.str($r('app.string.settings_066')))
                  .fontSize(11)
                  .fontColor(this.translateKey.trim().length > 0 ? '#2FA866' : this.theme.textMuted)
              }
              .width('100%')

              TextInput({ placeholder: i18n.str($r('app.string.settings_073')), text: this.translateKey })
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

              Text(i18n.str($r('app.string.settings_068')))
                .fontSize(12)
                .fontColor(this.theme.textSecondary)
                .width('100%')
              TextInput({ placeholder: i18n.str($r('app.string.settings_074')), text: this.translateModel })
                .height(40)
                .fontSize(13)
                .fontColor(this.theme.textPrimary)
                .backgroundColor(this.theme.surfaceSoft)
                .onChange((v: string) => {
                  this.translateModel = v;
                })

              if (this.currentTranslatePreset().url.length > 0) {
                Text(i18n.str($r('app.string.settings_070')))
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
          Text(i18n.str($r('app.string.settings_075')))
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 10 }) {
            Text(i18n.str($r('app.string.settings_076')))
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
        }
        .padding({ left: 16, right: 16, top: 16, bottom: 28 })
      }
      .layoutWeight(1)
      .clip(true)

      // 固定底部玻璃操作栏（系统沉浸光感仅对 Tabs 底栏/标题栏/弹窗等生效，自定义底栏使用同规格毛玻璃）
      Column({ space: 6 }) {
        Button(i18n.str($r('app.string.settings_077')))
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
