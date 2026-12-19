import { i18n } from '../I18n';
import { webview } from '@kit.ArkWeb';
import { http } from '@kit.NetworkKit';

// 最小往返自检结果：WebView 加载、JS→原生同步桥、JS→原生异步 HTTP 桥、原生→JS 回调。
export interface SandboxTestResult {
  webLoaded: boolean;
  pingOk: boolean;
  pingMs: number;
  httpOk: boolean;
  httpStatus: number;
  httpMs: number;
  httpPreview: string;
  error: string;
}

interface HttpBridgeResult {
  status: number;
  body: string;
  error: string;
}

// 注入到 WebView 的原生桥。
// 注意：当前模拟器/SDK 的 javaScriptProxy asyncMethodList 不会稳定返回标准 Promise，
// 因此异步请求统一采用「JS 同步调用 httpGet(id,url) 发起 → 原生完成后 runJavaScript 回调」。
export class JsBridge {
  private owner: JsSandboxService;

  constructor(owner: JsSandboxService) {
    this.owner = owner;
  }

  ping(): string {
    return 'pong';
  }

  // 同步发起，结果通过 window.__lxHttpCb(requestId, json) 异步回传。
  httpGet(requestId: string, url: string): void {
    void this.owner.handleHttpGet(requestId, url);
  }

  report(json: string): void {
    this.owner.onReport(json);
  }
}

export class JsSandboxService {
  private static instance: JsSandboxService | null = null;
  private controller: webview.WebviewController | null = null;
  private bridge: JsBridge;
  private pageLoaded: boolean = false;
  private testResolve: ((r: SandboxTestResult) => void) | null = null;
  private testTimer: number = -1;

  private constructor() {
    this.bridge = new JsBridge(this);
  }

  static getInstance(): JsSandboxService {
    if (!JsSandboxService.instance) {
      JsSandboxService.instance = new JsSandboxService();
    }
    return JsSandboxService.instance;
  }

  getBridge(): JsBridge {
    return this.bridge;
  }

  attach(controller: webview.WebviewController): void {
    this.controller = controller;
    this.pageLoaded = false;
  }

  markPageLoaded(): void {
    this.pageLoaded = true;
  }

  isPageLoaded(): boolean {
    return this.pageLoaded;
  }

  async handleHttpGet(requestId: string, url: string): Promise<void> {
    const req = http.createHttp();
    const header: Record<string, string> = { 'User-Agent': 'PRTS-Audio-Terminal/1.0' };
    let payload: HttpBridgeResult;
    try {
      const options: http.HttpRequestOptions = {
        method: http.RequestMethod.GET,
        header: header,
        connectTimeout: 6000,
        readTimeout: 6000,
        expectDataType: http.HttpDataType.STRING,
      };
      const res = await req.request(url, options);
      payload = {
        status: res.responseCode,
        body: String(res.result).slice(0, 200),
        error: '',
      };
    } catch (e) {
      payload = {
        status: 0,
        body: '',
        error: e instanceof Error ? e.message : String(e),
      };
    } finally {
      req.destroy();
    }
    this.deliverHttp(requestId, JSON.stringify(payload));
  }

  // 把 HTTP 结果以 JS 字符串字面量形式安全回传到页面。
  private deliverHttp(requestId: string, json: string): void {
    if (!this.controller) {
      return;
    }
    const literal = JSON.stringify(json);
    const safeId = JSON.stringify(requestId);
    const script = `window.__lxHttpCb && window.__lxHttpCb(${safeId}, ${literal});`;
    this.controller.runJavaScript(script).catch(() => {});
  }

  onReport(json: string): void {
    if (this.testTimer !== -1) {
      clearTimeout(this.testTimer);
      this.testTimer = -1;
    }
    if (!this.testResolve) {
      return;
    }
    const resolve = this.testResolve;
    this.testResolve = null;
    try {
      const parsed = JSON.parse(json) as SandboxTestResult;
      resolve(parsed);
    } catch {
      const fail: SandboxTestResult = {
        webLoaded: true,
        pingOk: false,
        pingMs: 0,
        httpOk: false,
        httpStatus: 0,
        httpMs: 0,
        httpPreview: '',
        error: i18n.str($r('app.string.jsbox_001')),
      };
      resolve(fail);
    }
  }

  // 注入自检 JS：同步 ping + 回调式 httpGet，最终通过 nativeBridge.report 回传。
  async selfTest(): Promise<SandboxTestResult> {
    if (!this.controller || !this.pageLoaded) {
      const fail: SandboxTestResult = {
        webLoaded: false,
        pingOk: false,
        pingMs: 0,
        httpOk: false,
        httpStatus: 0,
        httpMs: 0,
        httpPreview: '',
        error: i18n.str($r('app.string.jsbox_002')),
      };
      return fail;
    }

    return new Promise<SandboxTestResult>((resolve: (r: SandboxTestResult) => void) => {
      this.testResolve = resolve;
      this.testTimer = setTimeout(() => {
        if (this.testResolve) {
          this.testResolve = null;
          const timeout: SandboxTestResult = {
            webLoaded: true,
            pingOk: false,
            pingMs: 0,
            httpOk: false,
            httpStatus: 0,
            httpMs: 0,
            httpPreview: '',
            error: i18n.str($r('app.string.jsbox_003')),
          };
          resolve(timeout);
        }
      }, 12000);

      const script =
        '(function(){' +
        'var t0=Date.now();var ping="";' +
        'try{ping=window.nativeBridge.ping();}catch(e){ping="ERR:"+e;}' +
        'var pingMs=Date.now()-t0;' +
        'var h0=Date.now();var done=false;' +
        'function finish(extra){' +
        'if(done)return;done=true;' +
        'try{' +
        'var base={webLoaded:true,pingOk:ping==="pong",pingMs:pingMs,httpMs:Date.now()-h0};' +
        'for(var k in extra){base[k]=extra[k];}' +
        'window.nativeBridge.report(JSON.stringify(base));' +
        '}catch(e){}' +
        '}' +
        'var reqId="r"+Date.now();' +
        'var timer=setTimeout(function(){' +
        i18n.str($r('app.string.jsbox_004')) +
        '},8000);' +
        'window.__lxHttpCb=function(id,s){' +
        'if(id!==reqId)return;' +
        'clearTimeout(timer);' +
        'var r={};try{r=JSON.parse(s);}catch(e){r={status:0,body:"",error:"parse"};}' +
        'finish({httpOk:r.status>=200&&r.status<400,httpStatus:r.status,' +
        'httpPreview:(r.body||"").slice(0,60),error:r.error||""});' +
        '};' +
        'try{' +
        'window.nativeBridge.httpGet(reqId,"https://www.baidu.com/");' +
        '}catch(e){clearTimeout(timer);finish({httpOk:false,httpStatus:0,httpPreview:"",error:String(e)});}' +
        '})();';

      this.controller!.runJavaScript(script).catch(() => {
        if (this.testResolve) {
          this.testResolve = null;
          const fail: SandboxTestResult = {
            webLoaded: true,
            pingOk: false,
            pingMs: 0,
            httpOk: false,
            httpStatus: 0,
            httpMs: 0,
            httpPreview: '',
            error: i18n.str($r('app.string.jsbox_005')),
          };
          resolve(fail);
        }
      });
    });
  }
}
