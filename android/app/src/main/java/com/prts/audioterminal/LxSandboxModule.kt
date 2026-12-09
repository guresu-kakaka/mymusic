package com.prts.audioterminal

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Runs LX Music (洛雪音乐) scripts inside a headless Android Chromium V8 WebView
 * with native Kotlin HTTP bridging for lx.request (zero CORS, full ES2024 & async/await,
 * zero Hermes JS-thread blocking).
 */
class LxSandboxModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val mainHandler = Handler(Looper.getMainLooper())
  private val httpPool = Executors.newCachedThreadPool()
  private val callSeq = AtomicInteger(1)

  private var webView: WebView? = null
  private var pageReady = false
  private val pendingPageCallbacks = mutableListOf<() -> Unit>()

  private val initPromises = ConcurrentHashMap<String, Promise>()
  private val invokePromises = ConcurrentHashMap<String, Promise>()

  override fun getName(): String = "LxSandbox"

  private fun b64Encode(text: String): String {
    return Base64.encodeToString(text.toByteArray(StandardCharsets.UTF_8), Base64.NO_WRAP)
  }

  private fun ensureWebViewReady(onReady: () -> Unit) {
    mainHandler.post {
      if (pageReady && webView != null) {
        onReady()
        return@post
      }
      pendingPageCallbacks.add(onReady)
      if (webView != null) return@post

      try {
        @SuppressLint("SetJavaScriptEnabled")
        val wv = WebView(reactContext).apply {
          settings.javaScriptEnabled = true
          settings.domStorageEnabled = true
          addJavascriptInterface(NativeBridge(), "AndroidLxBridge")
          webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
              pageReady = true
              val cbs = pendingPageCallbacks.toList()
              pendingPageCallbacks.clear()
              cbs.forEach { it() }
            }
          }
        }
        webView = wv
        wv.loadDataWithBaseURL(
          "https://lx.local/",
          HOST_HTML,
          "text/html",
          "utf-8",
          null
        )
      } catch (e: Exception) {
        val cbs = pendingPageCallbacks.toList()
        pendingPageCallbacks.clear()
        // Fail any pending promises cleanly
        initPromises.values.forEach { it.reject("WEBVIEW_INIT_ERROR", e.message, e) }
        initPromises.clear()
        cbs.forEach { _ -> }
      }
    }
  }

  private fun evalJs(js: String) {
    mainHandler.post {
      try {
        webView?.evaluateJavascript(js, null)
      } catch (_: Exception) {
      }
    }
  }

  @ReactMethod
  fun loadScript(pluginId: String, code: String, metaJson: String, promise: Promise) {
    ensureWebViewReady {
      val prev = initPromises.put(pluginId, promise)
      prev?.resolve("{}")

      // Safety timeout in case a script never emits lx.send('inited')
      mainHandler.postDelayed({
        val pending = initPromises.remove(pluginId)
        pending?.resolve("{}")
      }, 4500)

      val codeB64 = b64Encode(code)
      val metaB64 = b64Encode(metaJson)
      val pidEsc = JSONObject.quote(pluginId)
      evalJs("window.__lxLoad($pidEsc, '$codeB64', '$metaB64');")
    }
  }

  @ReactMethod
  fun invokeMusicUrl(
    pluginId: String,
    source: String,
    quality: String,
    musicInfoJson: String,
    promise: Promise
  ) {
    ensureWebViewReady {
      val callId = "c_${callSeq.getAndIncrement()}"
      invokePromises[callId] = promise

      mainHandler.postDelayed({
        val pending = invokePromises.remove(callId)
        pending?.reject("LX_TIMEOUT", "LX 音源解析超时(12s)")
      }, 12000)

      val infoB64 = b64Encode(musicInfoJson)
      val pidEsc = JSONObject.quote(pluginId)
      val srcEsc = JSONObject.quote(source)
      val qualEsc = JSONObject.quote(quality)
      evalJs("window.__lxInvoke('$callId', $pidEsc, $srcEsc, $qualEsc, '$infoB64');")
    }
  }

  @ReactMethod
  fun unloadScript(pluginId: String) {
    val pidEsc = JSONObject.quote(pluginId)
    evalJs("window.__lxUnload && window.__lxUnload($pidEsc);")
  }

  inner class NativeBridge {
    @JavascriptInterface
    fun onInited(pluginId: String, sourcesJson: String) {
      val p = initPromises.remove(pluginId)
      p?.resolve(sourcesJson)
    }

    @JavascriptInterface
    fun onLoadError(pluginId: String, errorMsg: String) {
      val p = initPromises.remove(pluginId)
      p?.reject("LX_LOAD_ERROR", errorMsg)
    }

    @JavascriptInterface
    fun onInvokeResult(callId: String, ok: Boolean, payload: String) {
      val p = invokePromises.remove(callId) ?: return
      if (ok) {
        p.resolve(payload)
      } else {
        p.reject("LX_INVOKE_ERROR", payload)
      }
    }

    @JavascriptInterface
    fun httpRequest(reqId: String, urlStr: String, optsJson: String) {
      httpPool.execute {
        try {
          val opts = if (optsJson.isNotBlank()) JSONObject(optsJson) else JSONObject()
          val method = opts.optString("method", "GET").uppercase()
          val timeout = opts.optInt("timeout", 10000).coerceIn(2000, 15000)

          var currentUrl = urlStr
          var redirects = 0
          var conn: HttpURLConnection? = null

          while (redirects < 5) {
            val url = URL(currentUrl)
            val c = (url.openConnection() as HttpURLConnection).apply {
              requestMethod = method
              connectTimeout = timeout
              readTimeout = timeout
              instanceFollowRedirects = true
              setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
              )
            }

            val headersObj = opts.optJSONObject("headers")
            if (headersObj != null) {
              val keys = headersObj.keys()
              while (keys.hasNext()) {
                val k = keys.next()
                val v = headersObj.optString(k, "")
                if (v.isNotEmpty()) c.setRequestProperty(k, v)
              }
            }

            val bodyStr = opts.optString("bodyStr", "")
            if (bodyStr.isNotEmpty() && method != "GET" && method != "HEAD") {
              c.doOutput = true
              OutputStreamWriter(c.outputStream, StandardCharsets.UTF_8).use { writer ->
                writer.write(bodyStr)
                writer.flush()
              }
            }

            val code = c.responseCode
            if (code in listOf(301, 302, 303, 307, 308)) {
              val loc = c.getHeaderField("Location")
              if (!loc.isNullOrBlank()) {
                c.disconnect()
                currentUrl = URL(url, loc).toString()
                redirects += 1
                continue
              }
            }
            conn = c
            break
          }

          val finalConn = conn ?: throw RuntimeException("Too many redirects")
          val statusCode = finalConn.responseCode
          val statusMsg = finalConn.responseMessage ?: ""
          val stream = if (statusCode >= 400) finalConn.errorStream else finalConn.inputStream
          val rawText = if (stream != null) {
            BufferedReader(InputStreamReader(stream, StandardCharsets.UTF_8)).use { it.readText() }
          } else {
            ""
          }

          val respHeaders = JSONObject()
          finalConn.headerFields?.forEach { (k, v) ->
            if (k != null && !v.isNullOrEmpty()) {
              respHeaders.put(k.lowercase(), v.joinToString(", "))
            }
          }
          finalConn.disconnect()

          val resultObj = JSONObject().apply {
            put("statusCode", statusCode)
            put("statusMessage", statusMsg)
            put("headers", respHeaders)
            put("raw", rawText)
            put("url", currentUrl)
          }
          val respB64 = b64Encode(resultObj.toString())
          evalJs("window.__lxOnHttp('$reqId', null, '$respB64');")
        } catch (e: Exception) {
          val errB64 = b64Encode(e.message ?: "HTTP request failed")
          evalJs("window.__lxOnHttp('$reqId', '$errB64', null);")
        }
      }
    }
  }

  override fun invalidate() {
    super.invalidate()
    mainHandler.post {
      try {
        webView?.destroy()
      } catch (_: Exception) {
      }
      webView = null
      pageReady = false
    }
  }

  companion object {
    private val HOST_HTML = """
<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
(function() {
  const EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' };
  const instances = {};
  const pendingHttp = {};
  let httpSeq = 1;

  function b64DecodeUtf8(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function pureMd5(str) {
    const bytes = new TextEncoder().encode(String(str));
    const bitLen = bytes.length * 8;
    const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, bitLen >>> 0, true);
    view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const s = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    for (let off = 0; off < paddedLen; off += 64) {
      const M = new Uint32Array(16);
      for (let j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) >>> 0;
        A = D; D = C; C = B;
        B = (B + ((F << s[i]) | (F >>> (32 - s[i])))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = new Uint8Array(16);
    const ov = new DataView(out.buffer);
    ov.setUint32(0, a0, true); ov.setUint32(4, b0, true); ov.setUint32(8, c0, true); ov.setUint32(12, d0, true);
    return Array.from(out).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function makeBuffer(input, enc) {
    let bytes;
    if (typeof input === 'string') {
      if (enc === 'base64') {
        const bin = atob(input);
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } else if (enc === 'hex') {
        bytes = new Uint8Array(Math.floor(input.length / 2));
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(input.slice(i * 2, i * 2 + 2), 16);
      } else {
        bytes = new TextEncoder().encode(input);
      }
    } else if (input instanceof Uint8Array) {
      bytes = new Uint8Array(input);
    } else {
      bytes = new Uint8Array(input || []);
    }
    bytes.toString = function(format) {
      if (format === 'base64') {
        let bin = '';
        for (let i = 0; i < this.length; i++) bin += String.fromCharCode(this[i]);
        return btoa(bin);
      }
      if (format === 'hex') {
        return Array.from(this).map(b => b.toString(16).padStart(2, '0')).join('');
      }
      return new TextDecoder('utf-8').decode(this);
    };
    return bytes;
  }

  const BufferShim = {
    from: makeBuffer,
    alloc: (n) => makeBuffer(new Uint8Array(n)),
    isBuffer: (x) => x instanceof Uint8Array,
    concat: (arr) => {
      const total = arr.reduce((s, a) => s + a.length, 0);
      const out = new Uint8Array(total);
      let off = 0;
      for (const a of arr) { out.set(a, off); off += a.length; }
      return makeBuffer(out);
    },
    bufToString: (b, fmt) => makeBuffer(b).toString(fmt || 'utf8'),
  };

  window.__lxOnHttp = function(reqId, errB64, respB64) {
    const cb = pendingHttp[reqId];
    delete pendingHttp[reqId];
    if (!cb) return;
    if (errB64) {
      cb(new Error(b64DecodeUtf8(errB64)), null, null);
      return;
    }
    try {
      const parsed = JSON.parse(b64DecodeUtf8(respB64));
      let body = parsed.raw;
      try { body = JSON.parse(parsed.raw); } catch (_) {}
      const resp = {
        statusCode: parsed.statusCode,
        statusMessage: parsed.statusMessage,
        headers: parsed.headers || {},
        body,
        raw: parsed.raw,
      };
      cb(null, resp, body);
    } catch (e) {
      cb(e, null, null);
    }
  };

  window.__lxLoad = function(pluginId, codeB64, metaB64) {
    try {
      const code = b64DecodeUtf8(codeB64);
      const meta = JSON.parse(b64DecodeUtf8(metaB64));
      const inst = { handler: null, inited: null };
      instances[pluginId] = inst;

      const lx = {
        EVENT_NAMES,
        version: '2.0.0',
        env: 'mobile',
        currentScriptInfo: {
          name: meta.name || pluginId,
          description: meta.description || '',
          version: meta.version || '1.0.0',
          author: meta.author || '',
          homepage: '',
          rawScript: code,
        },
        on(ev, fn) {
          if (ev === EVENT_NAMES.request && typeof fn === 'function') {
            inst.handler = fn;
          }
        },
        send(ev, data) {
          if (ev === EVENT_NAMES.inited && data) {
            inst.inited = data;
            AndroidLxBridge.onInited(pluginId, JSON.stringify(data.sources || {}));
          }
          return Promise.resolve();
        },
        request(url, optsOrCb, maybeCb) {
          const opts = typeof optsOrCb === 'function' ? {} : (optsOrCb || {});
          const cb = typeof optsOrCb === 'function' ? optsOrCb : maybeCb;
          const reqId = 'r_' + (httpSeq++);
          if (cb) pendingHttp[reqId] = cb;
          const headers = Object.assign({}, opts.headers || {});
          let bodyStr = '';
          if (opts.form && typeof opts.form === 'object') {
            bodyStr = new URLSearchParams(opts.form).toString();
            if (!headers['Content-Type'] && !headers['content-type']) {
              headers['Content-Type'] = 'application/x-www-form-urlencoded';
            }
          } else if (opts.body !== undefined && opts.body !== null) {
            bodyStr = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
            if (typeof opts.body !== 'string' && !headers['Content-Type'] && !headers['content-type']) {
              headers['Content-Type'] = 'application/json';
            }
          }
          AndroidLxBridge.httpRequest(reqId, String(url), JSON.stringify({
            method: opts.method || 'GET',
            headers,
            bodyStr,
            timeout: opts.timeout || 10000,
          }));
          return () => { delete pendingHttp[reqId]; };
        },
        utils: {
          buffer: BufferShim,
          crypto: {
            md5: pureMd5,
            randomBytes: (n) => {
              const a = new Uint8Array(n);
              crypto.getRandomValues(a);
              return makeBuffer(a);
            },
            aesEncrypt: () => makeBuffer(new Uint8Array(0)),
            rsaEncrypt: () => makeBuffer(new Uint8Array(0)),
          },
          zlib: {
            inflate: async (b) => b,
            deflate: async (b) => b,
          },
        },
      };

      const scopedGlobal = Object.create(window);
      scopedGlobal.lx = lx;
      scopedGlobal.Buffer = BufferShim;
      scopedGlobal.globalThis = scopedGlobal;
      scopedGlobal.self = scopedGlobal;
      scopedGlobal.global = scopedGlobal;
      scopedGlobal.console = { log: () => {}, warn: () => {}, error: () => {} };

      const fn = new Function('globalThis', 'lx', 'window', 'self', 'Buffer', code);
      fn(scopedGlobal, lx, scopedGlobal, scopedGlobal, BufferShim);

      if (inst.inited) {
        AndroidLxBridge.onInited(pluginId, JSON.stringify(inst.inited.sources || {}));
      }
    } catch (e) {
      AndroidLxBridge.onLoadError(pluginId, (e && e.message) ? e.message : String(e));
    }
  };

  window.__lxInvoke = function(callId, pluginId, source, quality, infoB64) {
    try {
      const inst = instances[pluginId];
      if (!inst || typeof inst.handler !== 'function') {
        AndroidLxBridge.onInvokeResult(callId, false, 'LX 插件未就绪');
        return;
      }
      const musicInfo = JSON.parse(b64DecodeUtf8(infoB64));
      Promise.resolve(inst.handler({
        source,
        action: 'musicUrl',
        info: { type: quality, musicInfo },
      })).then(
        (res) => {
          if (typeof res === 'string' && /^https?:\/\//i.test(res.trim())) {
            AndroidLxBridge.onInvokeResult(callId, true, res.trim());
          } else {
            AndroidLxBridge.onInvokeResult(callId, false, '未返回有效音频链接');
          }
        },
        (err) => {
          AndroidLxBridge.onInvokeResult(callId, false, (err && err.message) ? err.message : String(err));
        }
      );
    } catch (e) {
      AndroidLxBridge.onInvokeResult(callId, false, (e && e.message) ? e.message : String(e));
    }
  };

  window.__lxUnload = function(pluginId) {
    delete instances[pluginId];
  };
})();
</script>
</body>
</html>
    """.trimIndent()
  }
}
