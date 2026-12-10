#import "LxSandboxModule.h"
#import <WebKit/WebKit.h>

@interface LxSandboxModule () <WKScriptMessageHandler, WKNavigationDelegate>

@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, assign) BOOL pageReady;
@property (nonatomic, strong) NSMutableArray<dispatch_block_t> *pendingCallbacks;
@property (nonatomic, strong) NSMutableDictionary<NSString *, NSDictionary *> *initPromises;
@property (nonatomic, strong) NSMutableDictionary<NSString *, NSDictionary *> *invokePromises;
@property (nonatomic, assign) NSInteger callSeq;
@property (nonatomic, strong) NSURLSession *urlSession;

@end

@implementation LxSandboxModule

RCT_EXPORT_MODULE(LxSandbox)

+ (BOOL)requiresMainQueueSetup {
  return YES;
}

- (instancetype)init {
  self = [super init];
  if (self) {
    _pendingCallbacks = [NSMutableArray array];
    _initPromises = [NSMutableDictionary dictionary];
    _invokePromises = [NSMutableDictionary dictionary];
    _callSeq = 1;
    NSURLSessionConfiguration *cfg = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    cfg.timeoutIntervalForRequest = 15.0;
    cfg.timeoutIntervalForResource = 20.0;
    _urlSession = [NSURLSession sessionWithConfiguration:cfg];
  }
  return self;
}

- (void)invalidate {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self.webView) {
      [self.webView.configuration.userContentController removeScriptMessageHandlerForName:@"iosLxBridge"];
      [self.webView stopLoading];
      self.webView = nil;
    }
    self.pageReady = NO;
  });
}

- (NSString *)b64Encode:(NSString *)text {
  NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
  return [data base64EncodedStringWithOptions:0] ?: @"";
}

- (NSString *)jsQuote:(NSString *)str {
  if (!str) return @"\"\"";
  NSData *json = [NSJSONSerialization dataWithJSONObject:@[str] options:0 error:nil];
  if (!json) return @"\"\"";
  NSString *arr = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
  if (arr.length >= 2) {
    return [arr substringWithRange:NSMakeRange(1, arr.length - 2)];
  }
  return @"\"\"";
}

- (void)ensureWebViewReady:(dispatch_block_t)onReady {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self.pageReady && self.webView != nil) {
      onReady();
      return;
    }
    [self.pendingCallbacks addObject:[onReady copy]];
    if (self.webView != nil) return;

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    WKUserContentController *ucc = [[WKUserContentController alloc] init];
    [ucc addScriptMessageHandler:self name:@"iosLxBridge"];
    config.userContentController = ucc;

    WKWebView *wv = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    wv.navigationDelegate = self;
    self.webView = wv;
    [wv loadHTMLString:[self hostHTML] baseURL:[NSURL URLWithString:@"https://lx.local/"]];
  });
}

- (void)evalJS:(NSString *)js {
  dispatch_async(dispatch_get_main_queue(), ^{
    [self.webView evaluateJavaScript:js completionHandler:nil];
  });
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
  self.pageReady = YES;
  NSArray<dispatch_block_t> *cbs = [self.pendingCallbacks copy];
  [self.pendingCallbacks removeAllObjects];
  for (dispatch_block_t cb in cbs) {
    cb();
  }
}

RCT_EXPORT_METHOD(loadScript:(NSString *)pluginId
                  code:(NSString *)code
                  metaJson:(NSString *)metaJson
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [self ensureWebViewReady:^{
    NSDictionary *prev = self.initPromises[pluginId];
    if (prev) {
      RCTPromiseResolveBlock prevResolve = prev[@"resolve"];
      if (prevResolve) prevResolve(@"{}");
    }
    self.initPromises[pluginId] = @{ @"resolve": [resolve copy], @"reject": [reject copy] };

    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(4.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      NSDictionary *pending = self.initPromises[pluginId];
      if (pending) {
        [self.initPromises removeObjectForKey:pluginId];
        RCTPromiseResolveBlock r = pending[@"resolve"];
        if (r) r(@"{}");
      }
    });

    NSString *codeB64 = [self b64Encode:code];
    NSString *metaB64 = [self b64Encode:metaJson];
    NSString *pidEsc = [self jsQuote:pluginId];
    [self evalJS:[NSString stringWithFormat:@"window.__lxLoad(%@, '%@', '%@');", pidEsc, codeB64, metaB64]];
  }];
}

RCT_EXPORT_METHOD(invokeMusicUrl:(NSString *)pluginId
                  source:(NSString *)source
                  quality:(NSString *)quality
                  musicInfoJson:(NSString *)musicInfoJson
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [self ensureWebViewReady:^{
    NSString *callId = [NSString stringWithFormat:@"c_%ld", (long)(self.callSeq++)];
    self.invokePromises[callId] = @{ @"resolve": [resolve copy], @"reject": [reject copy] };

    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(12.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      NSDictionary *pending = self.invokePromises[callId];
      if (pending) {
        [self.invokePromises removeObjectForKey:callId];
        RCTPromiseRejectBlock rj = pending[@"reject"];
        if (rj) rj(@"LX_TIMEOUT", @"LX 音源解析超时(12s)", nil);
      }
    });

    NSString *infoB64 = [self b64Encode:musicInfoJson];
    NSString *pidEsc = [self jsQuote:pluginId];
    NSString *srcEsc = [self jsQuote:source];
    NSString *qualEsc = [self jsQuote:quality];
    [self evalJS:[NSString stringWithFormat:@"window.__lxInvoke('%@', %@, %@, %@, '%@');",
                  callId, pidEsc, srcEsc, qualEsc, infoB64]];
  }];
}

RCT_EXPORT_METHOD(unloadScript:(NSString *)pluginId) {
  NSString *pidEsc = [self jsQuote:pluginId];
  [self evalJS:[NSString stringWithFormat:@"window.__lxUnload && window.__lxUnload(%@);", pidEsc]];
}

#pragma mark - WKScriptMessageHandler

- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message {
  if (![message.name isEqualToString:@"iosLxBridge"]) return;
  if (![message.body isKindOfClass:[NSDictionary class]]) return;

  NSDictionary *msg = (NSDictionary *)message.body;
  NSString *type = msg[@"type"];

  if ([type isEqualToString:@"onInited"]) {
    NSString *pluginId = msg[@"pluginId"];
    NSString *sourcesJson = msg[@"sourcesJson"] ?: @"{}";
    NSDictionary *p = self.initPromises[pluginId];
    if (p) {
      [self.initPromises removeObjectForKey:pluginId];
      RCTPromiseResolveBlock resolve = p[@"resolve"];
      if (resolve) resolve(sourcesJson);
    }
  } else if ([type isEqualToString:@"onLoadError"]) {
    NSString *pluginId = msg[@"pluginId"];
    NSString *errorMsg = msg[@"errorMsg"] ?: @"LX load error";
    NSDictionary *p = self.initPromises[pluginId];
    if (p) {
      [self.initPromises removeObjectForKey:pluginId];
      RCTPromiseRejectBlock reject = p[@"reject"];
      if (reject) reject(@"LX_LOAD_ERROR", errorMsg, nil);
    }
  } else if ([type isEqualToString:@"onInvokeResult"]) {
    NSString *callId = msg[@"callId"];
    BOOL ok = [msg[@"ok"] boolValue];
    NSString *payload = msg[@"payload"] ?: @"";
    NSDictionary *p = self.invokePromises[callId];
    if (p) {
      [self.invokePromises removeObjectForKey:callId];
      if (ok) {
        RCTPromiseResolveBlock resolve = p[@"resolve"];
        if (resolve) resolve(payload);
      } else {
        RCTPromiseRejectBlock reject = p[@"reject"];
        if (reject) reject(@"LX_INVOKE_ERROR", payload, nil);
      }
    }
  } else if ([type isEqualToString:@"httpRequest"]) {
    NSString *reqId = msg[@"reqId"];
    NSString *urlStr = msg[@"urlStr"];
    NSString *optsJson = msg[@"optsJson"] ?: @"{}";
    [self handleHttpRequest:reqId urlStr:urlStr optsJson:optsJson];
  }
}

- (void)handleHttpRequest:(NSString *)reqId urlStr:(NSString *)urlStr optsJson:(NSString *)optsJson {
  NSURL *url = [NSURL URLWithString:urlStr];
  if (!url) {
    NSString *errB64 = [self b64Encode:@"Invalid URL"];
    [self evalJS:[NSString stringWithFormat:@"window.__lxOnHttp('%@', '%@', null);", reqId, errB64]];
    return;
  }

  NSDictionary *opts = @{};
  NSData *optsData = [optsJson dataUsingEncoding:NSUTF8StringEncoding];
  if (optsData) {
    id parsed = [NSJSONSerialization JSONObjectWithData:optsData options:0 error:nil];
    if ([parsed isKindOfClass:[NSDictionary class]]) {
      opts = (NSDictionary *)parsed;
    }
  }

  NSString *method = [[opts[@"method"] isKindOfClass:[NSString class]] ? opts[@"method"] : @"GET" uppercaseString];
  double timeoutMs = [opts[@"timeout"] isKindOfClass:[NSNumber class]] ? [opts[@"timeout"] doubleValue] : 10000.0;
  NSTimeInterval timeoutSec = MAX(2.0, MIN(15.0, timeoutMs / 1000.0));

  NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:timeoutSec];
  req.HTTPMethod = method;
  [req setValue:@"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36" forHTTPHeaderField:@"User-Agent"];

  NSDictionary *headers = opts[@"headers"];
  if ([headers isKindOfClass:[NSDictionary class]]) {
    for (NSString *k in headers) {
      id val = headers[k];
      if ([val isKindOfClass:[NSString class]] && ((NSString *)val).length > 0) {
        [req setValue:(NSString *)val forHTTPHeaderField:k];
      }
    }
  }

  NSString *bodyStr = opts[@"bodyStr"];
  if ([bodyStr isKindOfClass:[NSString class]] && bodyStr.length > 0 &&
      ![method isEqualToString:@"GET"] && ![method isEqualToString:@"HEAD"]) {
    req.HTTPBody = [bodyStr dataUsingEncoding:NSUTF8StringEncoding];
  }

  __weak typeof(self) weakSelf = self;
  NSURLSessionDataTask *task = [self.urlSession dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    __strong typeof(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) return;

    if (error) {
      NSString *errB64 = [strongSelf b64Encode:error.localizedDescription ?: @"HTTP request failed"];
      [strongSelf evalJS:[NSString stringWithFormat:@"window.__lxOnHttp('%@', '%@', null);", reqId, errB64]];
      return;
    }

    NSHTTPURLResponse *httpResp = [response isKindOfClass:[NSHTTPURLResponse class]] ? (NSHTTPURLResponse *)response : nil;
    NSInteger statusCode = httpResp ? httpResp.statusCode : 200;
    NSString *statusMsg = [NSHTTPURLResponse localizedStringForStatusCode:statusCode] ?: @"";
    NSString *rawText = data ? ([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"") : @"";

    NSMutableDictionary *respHeaders = [NSMutableDictionary dictionary];
    if (httpResp) {
      [httpResp.allHeaderFields enumerateKeysAndObjectsUsingBlock:^(id key, id obj, BOOL *stop) {
        if ([key isKindOfClass:[NSString class]]) {
          respHeaders[[(NSString *)key lowercaseString]] = [NSString stringWithFormat:@"%@", obj];
        }
      }];
    }

    NSDictionary *resultObj = @{
      @"statusCode": @(statusCode),
      @"statusMessage": statusMsg,
      @"headers": respHeaders,
      @"raw": rawText,
      @"url": response.URL.absoluteString ?: urlStr,
    };
    NSData *resJsonData = [NSJSONSerialization dataWithJSONObject:resultObj options:0 error:nil];
    NSString *resJsonStr = resJsonData ? [[NSString alloc] initWithData:resJsonData encoding:NSUTF8StringEncoding] : @"{}";
    NSString *respB64 = [strongSelf b64Encode:resJsonStr];
    [strongSelf evalJS:[NSString stringWithFormat:@"window.__lxOnHttp('%@', null, '%@');", reqId, respB64]];
  }];
  [task resume];
}

#pragma mark - Headless LX Sandbox HTML

- (NSString *)hostHTML {
  return
  @"<!DOCTYPE html><html><head><meta charset='utf-8'/></head><body><script>"
  "(function(){"
  "const EVENT_NAMES={request:'request',inited:'inited',updateAlert:'updateAlert'};"
  "const instances={};const pendingHttp={};let httpSeq=1;"
  "function post(msg){window.webkit.messageHandlers.iosLxBridge.postMessage(msg);}"
  "function b64DecodeUtf8(b64){const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new TextDecoder('utf-8').decode(bytes);}"
  "function pureMd5(str){"
  "const bytes=new TextEncoder().encode(String(str));const bitLen=bytes.length*8;"
  "const paddedLen=(((bytes.length+8)>>6)+1)<<6;const buf=new Uint8Array(paddedLen);buf.set(bytes);buf[bytes.length]=0x80;"
  "const view=new DataView(buf.buffer);view.setUint32(paddedLen-8,bitLen>>>0,true);view.setUint32(paddedLen-4,Math.floor(bitLen/0x100000000)>>>0,true);"
  "let a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;"
  "const s=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];"
  "const K=new Uint32Array(64);for(let i=0;i<64;i++)K[i]=Math.floor(Math.abs(Math.sin(i+1))*0x100000000)>>>0;"
  "for(let off=0;off<paddedLen;off+=64){const M=new Uint32Array(16);for(let j=0;j<16;j++)M[j]=view.getUint32(off+j*4,true);"
  "let A=a0,B=b0,C=c0,D=d0;for(let i=0;i<64;i++){let F,g;if(i<16){F=(B&C)|(~B&D);g=i;}else if(i<32){F=(D&B)|(~D&C);g=(5*i+1)%16;}else if(i<48){F=B^C^D;g=(3*i+5)%16;}else{F=C^(B|~D);g=(7*i)%16;}"
  "F=(F+A+K[i]+M[g])>>>0;A=D;D=C;C=B;B=(B+((F<<s[i])|(F>>>(32-s[i]))))>>>0;}"
  "a0=(a0+A)>>>0;b0=(b0+B)>>>0;c0=(c0+C)>>>0;d0=(d0+D)>>>0;}"
  "const out=new Uint8Array(16);const ov=new DataView(out.buffer);ov.setUint32(0,a0,true);ov.setUint32(4,b0,true);ov.setUint32(8,c0,true);ov.setUint32(12,d0,true);"
  "return Array.from(out).map(b=>b.toString(16).padStart(2,'0')).join('');}"
  "function makeBuffer(input,enc){let bytes;if(typeof input==='string'){if(enc==='base64'){const bin=atob(input);bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);}else if(enc==='hex'){bytes=new Uint8Array(Math.floor(input.length/2));for(let i=0;i<bytes.length;i++)bytes[i]=parseInt(input.slice(i*2,i*2+2),16);}else{bytes=new TextEncoder().encode(input);}}else if(input instanceof Uint8Array){bytes=new Uint8Array(input);}else{bytes=new Uint8Array(input||[]);}"
  "bytes.toString=function(format){if(format==='base64'){let bin='';for(let i=0;i<this.length;i++)bin+=String.fromCharCode(this[i]);return btoa(bin);}if(format==='hex'){return Array.from(this).map(b=>b.toString(16).padStart(2,'0')).join('');}return new TextDecoder('utf-8').decode(this);};return bytes;}"
  "const BufferShim={from:makeBuffer,alloc:(n)=>makeBuffer(new Uint8Array(n)),isBuffer:(x)=>x instanceof Uint8Array,concat:(arr)=>{const total=arr.reduce((s,a)=>s+a.length,0);const out=new Uint8Array(total);let off=0;for(const a of arr){out.set(a,off);off+=a.length;}return makeBuffer(out);},bufToString:(b,fmt)=>makeBuffer(b).toString(fmt||'utf8')};"
  "window.__lxOnHttp=function(reqId,errB64,respB64){const cb=pendingHttp[reqId];delete pendingHttp[reqId];if(!cb)return;if(errB64){cb(new Error(b64DecodeUtf8(errB64)),null,null);return;}try{const parsed=JSON.parse(b64DecodeUtf8(respB64));let body=parsed.raw;try{body=JSON.parse(parsed.raw);}catch(_){}const resp={statusCode:parsed.statusCode,statusMessage:parsed.statusMessage,headers:parsed.headers||{},body,raw:parsed.raw};cb(null,resp,body);}catch(e){cb(e,null,null);}};"
  "window.__lxLoad=function(pluginId,codeB64,metaB64){try{const code=b64DecodeUtf8(codeB64);const meta=JSON.parse(b64DecodeUtf8(metaB64));const inst={handler:null,inited:null};instances[pluginId]=inst;"
  "const lx={EVENT_NAMES,version:'2.0.0',env:'mobile',currentScriptInfo:{name:meta.name||pluginId,description:meta.description||'',version:meta.version||'1.0.0',author:meta.author||'',homepage:'',rawScript:code},"
  "on(ev,fn){if(ev===EVENT_NAMES.request&&typeof fn==='function')inst.handler=fn;},"
  "send(ev,data){if(ev===EVENT_NAMES.inited&&data){inst.inited=data;post({type:'onInited',pluginId,sourcesJson:JSON.stringify(data.sources||{})});}return Promise.resolve();},"
  "request(url,optsOrCb,maybeCb){const opts=typeof optsOrCb==='function'?{}:(optsOrCb||{});const cb=typeof optsOrCb==='function'?optsOrCb:maybeCb;const reqId='r_'+(httpSeq++);if(cb)pendingHttp[reqId]=cb;const headers=Object.assign({},opts.headers||{});let bodyStr='';"
  "if(opts.form&&typeof opts.form==='object'){bodyStr=new URLSearchParams(opts.form).toString();if(!headers['Content-Type']&&!headers['content-type'])headers['Content-Type']='application/x-www-form-urlencoded';}"
  "else if(opts.body!==undefined&&opts.body!==null){bodyStr=typeof opts.body==='string'?opts.body:JSON.stringify(opts.body);if(typeof opts.body!=='string'&&!headers['Content-Type']&&!headers['content-type'])headers['Content-Type']='application/json';}"
  "post({type:'httpRequest',reqId,urlStr:String(url),optsJson:JSON.stringify({method:opts.method||'GET',headers,bodyStr,timeout:opts.timeout||10000})});return()=>{delete pendingHttp[reqId];};},"
  "utils:{buffer:BufferShim,crypto:{md5:pureMd5,randomBytes:(n)=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return makeBuffer(a);},aesEncrypt:()=>makeBuffer(new Uint8Array(0)),rsaEncrypt:()=>makeBuffer(new Uint8Array(0))},zlib:{inflate:async(b)=>b,deflate:async(b)=>b}}};"
  "const scopedGlobal=Object.create(window);scopedGlobal.lx=lx;scopedGlobal.Buffer=BufferShim;scopedGlobal.globalThis=scopedGlobal;scopedGlobal.self=scopedGlobal;scopedGlobal.global=scopedGlobal;scopedGlobal.console={log:()=>{},warn:()=>{},error:()=>{}};"
  "const fn=new Function('globalThis','lx','window','self','Buffer',code);fn(scopedGlobal,lx,scopedGlobal,scopedGlobal,BufferShim);"
  "if(inst.inited)post({type:'onInited',pluginId,sourcesJson:JSON.stringify(inst.inited.sources||{})});"
  "}catch(e){post({type:'onLoadError',pluginId,errorMsg:(e&&e.message)?e.message:String(e)});}};"
  "window.__lxInvoke=function(callId,pluginId,source,quality,infoB64){try{const inst=instances[pluginId];if(!inst||typeof inst.handler!=='function'){post({type:'onInvokeResult',callId,ok:false,payload:'LX 插件未就绪'});return;}"
  "const musicInfo=JSON.parse(b64DecodeUtf8(infoB64));Promise.resolve(inst.handler({source,action:'musicUrl',info:{type:quality,musicInfo}})).then((res)=>{if(typeof res==='string'&&/^https?:\\/\\//i.test(res.trim())){post({type:'onInvokeResult',callId,ok:true,payload:res.trim()});}else{post({type:'onInvokeResult',callId,ok:false,payload:'未返回有效音频链接'});}},(err)=>{post({type:'onInvokeResult',callId,ok:false,payload:(err&&err.message)?err.message:String(err)});});"
  "}catch(e){post({type:'onInvokeResult',callId,ok:false,payload:(e&&e.message)?e.message:String(e)});}};"
  "window.__lxUnload=function(pluginId){delete instances[pluginId];};"
  "})();"
  "</script></body></html>";
}

@end
