import { i18n } from '../I18n';
import { webview } from '@kit.ArkWeb';
import { http } from '@kit.NetworkKit';
import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0001;
const TAG = 'LxEngine';

export interface LxScriptMeta {
  name: string;
  version: string;
  author: string;
  description: string;
}

export interface LxPlatformInfo {
  qualitys?: string[];
}

export interface LxInitedSources {
  tx?: LxPlatformInfo;
  wy?: LxPlatformInfo;
  mg?: LxPlatformInfo;
  kw?: LxPlatformInfo;
  kg?: LxPlatformInfo;
}

interface PendingInvoke {
  resolve: (url: string | null) => void;
  timer: number;
}

interface InvokeResultPayload {
  url?: string;
  error?: string;
}

export interface LxMusicInfo {
  name: string;
  singer: string;
  songmid: string;
  mediaId: string;
  strMediaMid: string;
  id: string | number;
  albumName: string;
  interval: string;
}

interface InvokeInfo {
  type: string;
  musicInfo: LxMusicInfo;
}

interface InvokePayload {
  source: string;
  action: string;
  info: InvokeInfo;
}

function toHttpMethod(method: string): http.RequestMethod {
  switch (method.toUpperCase()) {
    case 'POST':
      return http.RequestMethod.POST;
    case 'PUT':
      return http.RequestMethod.PUT;
    case 'DELETE':
      return http.RequestMethod.DELETE;
    case 'HEAD':
      return http.RequestMethod.HEAD;
    case 'PATCH':
      return http.RequestMethod.POST;
    default:
      return http.RequestMethod.GET;
  }
}

/**
 * 注入到 ArkWeb 的原生桥。方法名必须与 lx_bridge.js 中 native('xxx') 一致。
 */
export class LxNativeBridge {
  private engine: LxEngine;

  constructor(engine: LxEngine) {
    this.engine = engine;
  }

  ping(): string {
    return 'pong';
  }

  report(json: string): void {
    this.engine.handleReport(json);
  }

  onInited(sourcesJson: string): void {
    this.engine.handleInited(sourcesJson);
  }

  scriptError(message: string): void {
    this.engine.handleScriptError(message);
  }

  invokeResult(requestId: string, resultJson: string): void {
    this.engine.handleInvokeResult(requestId, resultJson);
  }

  httpRequest(requestId: string, method: string, url: string, headersJson: string,
    body: string, timeoutMs: number): void {
    this.engine.handleHttpRequest(requestId, method, url, headersJson, body, timeoutMs);
  }
}

/**
 * LX Music 自定义音源运行时。
 * 全局只保留一个隐藏 WebView（由 Index 根挂载并 attach），同一时刻加载一个 LX 脚本；
 * 搜索由宿主完成（网易/QQ），脚本仅负责 musicUrl 取流。
 */
export class LxEngine {
  private static instance: LxEngine | null = null;

  static getInstance(): LxEngine {
    if (LxEngine.instance === null) {
      LxEngine.instance = new LxEngine();
    }
    return LxEngine.instance;
  }

  private controller: webview.WebviewController | null = null;
  private context: common.UIAbilityContext | null = null;
  private bridgeCode: string = '';
  private bridgeInjected: boolean = false;
  private pageReady: boolean = false;
  private readyWaiters: Array<() => void> = [];
  private currentScriptId: string = '';
  private initedSources: LxInitedSources | null = null;
  private initedResolve: ((sources: LxInitedSources | null) => void) | null = null;
  private initedTimer: number = -1;
  private invokePending: Map<string, PendingInvoke> = new Map();
  private lastError: string = '';
  private lastReport: string = '';
  private readonly nativeBridge: LxNativeBridge = new LxNativeBridge(this);

  getNativeBridge(): LxNativeBridge {
    return this.nativeBridge;
  }

  getLastError(): string {
    return this.lastError;
  }

  getLastReport(): string {
    return this.lastReport;
  }

  getCurrentScriptId(): string {
    return this.currentScriptId;
  }

  getInitedSources(): LxInitedSources | null {
    return this.initedSources;
  }

  isAttached(): boolean {
    return this.controller !== null;
  }

  attach(controller: webview.WebviewController, context: common.UIAbilityContext): void {
    this.controller = controller;
    this.context = context;
  }

  markPageReady(): void {
    if (this.pageReady) {
      return;
    }
    this.pageReady = true;
    const waiters: Array<() => void> = this.readyWaiters;
    this.readyWaiters = [];
    for (let i = 0; i < waiters.length; i++) {
      waiters[i]();
    }
  }

  private waitPageReady(timeoutMs: number = 2500): Promise<void> {
    if (this.pageReady) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let done: boolean = false;
      const finish: () => void = () => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer: number = setTimeout(finish, timeoutMs);
      this.readyWaiters.push(finish);
    });
  }

  async ensureBridge(): Promise<void> {
    if (this.bridgeInjected && this.controller !== null) {
      return;
    }
    if (this.context === null) {
      throw new Error(i18n.str($r('app.string.lx_001')));
    }
    await this.waitPageReady();
    if (this.bridgeCode.length === 0) {
      const data: Uint8Array =
        await this.context.resourceManager.getRawFileContent('lx_bridge.js');
      const decoder: util.TextDecoder = util.TextDecoder.create('utf-8');
      this.bridgeCode = decoder.decodeWithStream(data);
    }
    await this.runJs(this.bridgeCode);
    this.bridgeInjected = true;
  }

  private async runJs(script: string): Promise<void> {
    if (this.controller === null) {
      return;
    }
    try {
      await this.controller.runJavaScript(script);
    } catch (e) {
      hilog.error(DOMAIN, TAG, 'runJs failed: %{public}s', String(e));
    }
  }

  /**
   * 加载并执行某个 LX 脚本。等待脚本顶层 lx.send('inited')，最多 3s；
   * 超时不致命（部分脚本只注册 request handler）。
   */
  async loadScript(id: string, code: string, meta: LxScriptMeta): Promise<LxInitedSources | null> {
    await this.ensureBridge();
    this.currentScriptId = id;
    this.initedSources = null;
    this.lastError = '';

    const metaLiteral: string = JSON.stringify(JSON.stringify(meta));
    await this.runJs(`window.__lxReset && window.__lxReset(${metaLiteral});`);

    const initedPromise: Promise<LxInitedSources | null> =
      new Promise<LxInitedSources | null>((resolve) => {
        this.initedResolve = resolve;
        this.initedTimer = setTimeout(() => {
          this.initedResolve = null;
          this.initedTimer = -1;
          resolve(null);
        }, 3000);
      });

    await this.runJs(code);
    const sources: LxInitedSources | null = await initedPromise;
    this.initedSources = sources;
    hilog.info(DOMAIN, TAG, 'script %{public}s loaded, inited=%{public}s',
      id, sources === null ? 'timeout' : 'ok');
    return sources;
  }

  handleInited(sourcesJson: string): void {
    let parsed: LxInitedSources | null = null;
    try {
      parsed = JSON.parse(sourcesJson) as LxInitedSources;
    } catch (e) {
      parsed = null;
    }
    this.initedSources = parsed;
    if (this.initedTimer >= 0) {
      clearTimeout(this.initedTimer);
      this.initedTimer = -1;
    }
    if (this.initedResolve !== null) {
      const resolve = this.initedResolve;
      this.initedResolve = null;
      resolve(parsed);
    }
  }

  handleScriptError(message: string): void {
    this.lastError = message;
    hilog.warn(DOMAIN, TAG, 'script error: %{public}s', message);
  }

  handleReport(json: string): void {
    this.lastReport = json;
  }

  /**
   * 调用脚本 request handler 取单个音质的播放地址。
   */
  async invokeMusicUrl(platform: string, quality: string, info: LxMusicInfo,
    timeoutMs: number = 10000): Promise<string | null> {
    if (this.controller === null) {
      this.lastError = i18n.str($r('app.string.lx_002'));
      return null;
    }
    const requestId: string =
      'i' + Date.now().toString() + '_' + Math.floor(Math.random() * 100000).toString();

    const payload: InvokePayload = {
      source: platform,
      action: 'musicUrl',
      info: { type: quality, musicInfo: info }
    };

    const result: string | null = await new Promise<string | null>((resolve) => {
      const timer: number = setTimeout(() => {
        this.invokePending.delete(requestId);
        resolve(null);
      }, timeoutMs);
      this.invokePending.set(requestId, { resolve, timer });

      const payloadLiteral: string = JSON.stringify(JSON.stringify(payload));
      const script: string =
        `window.__lxInvokeRequest && window.__lxInvokeRequest(${JSON.stringify(requestId)}, ${payloadLiteral});`;
      this.runJs(script);
    });
    return result;
  }

  handleInvokeResult(requestId: string, resultJson: string): void {
    const pending: PendingInvoke | undefined = this.invokePending.get(requestId);
    if (pending === undefined) {
      return;
    }
    clearTimeout(pending.timer);
    this.invokePending.delete(requestId);

    let parsed: InvokeResultPayload = {};
    try {
      parsed = JSON.parse(resultJson) as InvokeResultPayload;
    } catch (e) {
      parsed = {};
    }
    if (parsed.url !== undefined && /^https?:\/\//i.test(parsed.url)) {
      pending.resolve(parsed.url.trim());
    } else {
      this.lastError = parsed.error !== undefined ? parsed.error : i18n.str($r('app.string.lx_003'));
      pending.resolve(null);
    }
  }

  async handleHttpRequest(requestId: string, method: string, url: string,
    headersJson: string, body: string, timeoutMs: number): Promise<void> {
    const req: http.HttpRequest = http.createHttp();
    let status: number = 0;
    let respHeaders: string = '{}';
    let respBody: string = '';
    let error: string = '';
    try {
      let headers: Record<string, string> = {};
      try {
        headers = JSON.parse(headersJson) as Record<string, string>;
      } catch (e) {
        headers = {};
      }
      const options: http.HttpRequestOptions = {
        method: toHttpMethod(method),
        header: headers,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        expectDataType: http.HttpDataType.STRING,
        usingCache: false
      };
      if (method.toUpperCase() !== 'GET' && method.toUpperCase() !== 'HEAD' && body.length > 0) {
        options.extraData = body;
      }
      const resp: http.HttpResponse = await req.request(url, options);
      status = resp.responseCode;
      respBody = typeof resp.result === 'string' ? resp.result : String(resp.result);
      try {
        respHeaders = JSON.stringify(resp.header);
      } catch (e) {
        respHeaders = '{}';
      }
    } catch (e) {
      error = String((e as Error)?.message ?? e);
    } finally {
      req.destroy();
    }

    const script: string =
      `window.__lxHttpResponse && window.__lxHttpResponse(${JSON.stringify(requestId)}, ${status}, ` +
      `${JSON.stringify(respHeaders)}, ${JSON.stringify(respBody)}, ${JSON.stringify(error)});`;
    await this.runJs(script);
  }

  private platformInfo(platform: string): LxPlatformInfo | undefined {
    if (this.initedSources === null) {
      return undefined;
    }
    switch (platform) {
      case 'tx':
        return this.initedSources.tx;
      case 'wy':
        return this.initedSources.wy;
      case 'mg':
        return this.initedSources.mg;
      case 'kw':
        return this.initedSources.kw;
      case 'kg':
        return this.initedSources.kg;
      default:
        return undefined;
    }
  }

  supportsPlatform(platform: string): boolean {
    if (this.initedSources === null) {
      return true;
    }
    return this.platformInfo(platform) !== undefined;
  }

  preferredQualities(platform: string): string[] {
    const info: LxPlatformInfo | undefined = this.platformInfo(platform);
    const declared: string[] | undefined = info?.qualitys;
    if (declared !== undefined && declared.length > 0) {
      return declared;
    }
    return ['128k', '320k', 'flac'];
  }
}
