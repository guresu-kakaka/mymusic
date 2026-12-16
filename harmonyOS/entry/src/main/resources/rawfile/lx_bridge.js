/*
 * LX Music 脚本适配层（注入到 ArkWeb 隐藏 WebView）。
 * 由原生 LxEngine 在执行每个音源脚本前注入。
 * 网络请求走 nativeBridge.httpRequest（回调式，绕过 CORS）；
 * 取流由原生通过 window.__lxInvokeRequest 触发脚本 request handler。
 */
(function () {
  if (window.__lxBridgeInstalled) {
    return;
  }
  window.__lxBridgeInstalled = true;

  var EVENT_NAMES = {
    inited: 'inited',
    request: 'request',
    updateAlert: 'updateAlert',
    update: 'update',
    status: 'status'
  };

  // ---------- 编码 / 加密（同步，供脚本 utils 使用） ----------
  var BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function utf8ToBytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function bytesToUtf8(bytes) {
    try {
      return decodeURIComponent(escape(String.fromCharCode.apply(null, bytes)));
    } catch (e) {
      return String.fromCharCode.apply(null, bytes);
    }
  }

  function bytesToBase64(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
      var n = (a << 16) | (b << 8) | c;
      out += BASE64_CHARS[(n >> 18) & 63];
      out += BASE64_CHARS[(n >> 12) & 63];
      out += i + 1 < bytes.length ? BASE64_CHARS[(n >> 6) & 63] : '=';
      out += i + 2 < bytes.length ? BASE64_CHARS[n & 63] : '=';
    }
    return out;
  }

  function base64ToBytes(b64) {
    var clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
    var len = clean.length;
    var pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    var out = new Uint8Array(Math.max(0, (len * 3) / 4 - pad));
    var p = 0;
    for (var i = 0; i < len; i += 4) {
      var c1 = BASE64_CHARS.indexOf(clean[i]);
      var c2 = BASE64_CHARS.indexOf(clean[i + 1]);
      var c3 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
      var c4 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
      var n = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
      if (p < out.length) out[p++] = (n >> 16) & 255;
      if (p < out.length) out[p++] = (n >> 8) & 255;
      if (p < out.length) out[p++] = n & 255;
    }
    return out;
  }

  function bytesToHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }

  function hexToBytes(hex) {
    var clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
    var out = new Uint8Array(Math.floor(clean.length / 2));
    for (var i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function pureMd5(input) {
    var bytes = utf8ToBytes(String(input));
    var bitLen = bytes.length * 8;
    var paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
    var buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    var view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, bitLen >>> 0, true);
    view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    var s = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    var K = new Uint32Array(64);
    for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    for (var off = 0; off < paddedLen; off += 64) {
      var M = new Uint32Array(16);
      for (var j = 0; j < 16; j++) M[j] = view.getUint32(off + j * 4, true);
      var A = a0, B = b0, C = c0, D = d0;
      for (var k = 0; k < 64; k++) {
        var F = 0, g = 0;
        if (k < 16) { F = (B & C) | (~B & D); g = k; }
        else if (k < 32) { F = (D & B) | (~D & C); g = (5 * k + 1) % 16; }
        else if (k < 48) { F = B ^ C ^ D; g = (3 * k + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * k) % 16; }
        F = (F + A + K[k] + M[g]) >>> 0;
        A = D; D = C; C = B;
        var rot = (F << s[k]) | (F >>> (32 - s[k]));
        B = (B + rot) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    var out = new Uint8Array(16);
    var ov = new DataView(out.buffer);
    ov.setUint32(0, a0, true); ov.setUint32(4, b0, true);
    ov.setUint32(8, c0, true); ov.setUint32(12, d0, true);
    return bytesToHex(out);
  }

  // 最小 Buffer 兼容（脚本常用 from/toString/concat）。
  function BufferCompat(input, encoding) {
    if (input == null) return new Uint8Array(0);
    if (typeof input === 'string') {
      var enc = String(encoding || 'utf8').toLowerCase();
      if (enc === 'base64') return base64ToBytes(input);
      if (enc === 'hex') return hexToBytes(input);
      return utf8ToBytes(input);
    }
    if (input instanceof Uint8Array) return new Uint8Array(input);
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (Array.isArray(input)) return new Uint8Array(input);
    return new Uint8Array(0);
  }
  BufferCompat.from = function (input, encoding) { return BufferCompat(input, encoding); };
  BufferCompat.alloc = function (size) { return new Uint8Array(size); };
  BufferCompat.isBuffer = function (o) { return o instanceof Uint8Array; };
  BufferCompat.concat = function (list) {
    var total = 0;
    for (var i = 0; i < list.length; i++) total += list[i].length;
    var out = new Uint8Array(total);
    var p = 0;
    for (var j = 0; j < list.length; j++) { out.set(list[j], p); p += list[j].length; }
    return out;
  };
  BufferCompat.byteLength = function (str) { return utf8ToBytes(String(str)).length; };
  Uint8Array.prototype.toString = function (encoding) {
    var enc = String(encoding || 'utf8').toLowerCase();
    if (enc === 'base64') return bytesToBase64(this);
    if (enc === 'hex') return bytesToHex(this);
    return bytesToUtf8(this);
  };

  // ---------- 原生桥调用 ----------
  function native(name, args) {
    try {
      if (window.nativeBridge && typeof window.nativeBridge[name] === 'function') {
        return window.nativeBridge[name].apply(window.nativeBridge, args || []);
      }
    } catch (e) {}
  }

  // ---------- LX 事件模型 ----------
  var requestHandler = null;
  var initedPayload = null;
  var httpSeq = 1;
  var pendingHttp = {};

  window.__lxHttpResponse = function (id, status, headersJson, body, error) {
    var cb = pendingHttp[id];
    if (!cb) return;
    delete pendingHttp[id];
    var headers = {};
    try { headers = JSON.parse(headersJson || '{}'); } catch (e) {}
    var parsed = body;
    try { parsed = JSON.parse(body); } catch (e) {}
    var resp = {
      statusCode: status,
      statusMessage: '',
      headers: headers,
      body: parsed,
      raw: body
    };
    if (error) cb(new Error(error), null, null);
    else cb(null, resp, parsed);
  };

  var lx = {
    EVENT_NAMES: EVENT_NAMES,
    version: '2.0.0',
    env: 'mobile',
    currentScriptInfo: {
      name: '', description: '', version: '', author: '', homepage: '', rawScript: ''
    },
    on: function (eventName, handler) {
      if (eventName === EVENT_NAMES.request && typeof handler === 'function') {
        requestHandler = handler;
      }
    },
    send: function (eventName, data) {
      if (eventName === EVENT_NAMES.inited && data) {
        initedPayload = data;
        // 标准 LX 协议：data = { sources: { tx:{qualitys}, ... } }；
        // 个别脚本直接上报平台 map，两种形态都兼容。
        var sources = (data.sources && typeof data.sources === 'object') ? data.sources : data;
        native('onInited', [JSON.stringify(sources)]);
      }
      return Promise.resolve();
    },
    request: function (url, optionsOrCb, maybeCb) {
      var opts = typeof optionsOrCb === 'function' ? {} : (optionsOrCb || {});
      var cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
      var id = 'h' + (httpSeq++);
      pendingHttp[id] = cb;

      var method = (opts.method || 'GET').toUpperCase();
      var headers = opts.headers || {};
      var bodyStr;
      if (opts.form && typeof opts.form === 'object') {
        bodyStr = Object.keys(opts.form).map(function (k) {
          return encodeURIComponent(k) + '=' + encodeURIComponent(String(opts.form[k] == null ? '' : opts.form[k]));
        }).join('&');
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      } else if (opts.body !== undefined && opts.body !== null) {
        if (typeof opts.body === 'string') bodyStr = opts.body;
        else {
          bodyStr = JSON.stringify(opts.body);
          if (!headers['Content-Type'] && !headers['content-type']) {
            headers['Content-Type'] = 'application/json';
          }
        }
      }
      var timeoutMs = Math.min(opts.timeout || 10000, 15000);
      native('httpRequest', [id, method, url, JSON.stringify(headers), bodyStr || '', timeoutMs]);
      return function () {};
    },
    utils: {
      buffer: {
        from: BufferCompat.from,
        bufToString: function (buf, format) { return BufferCompat.from(buf).toString(format || 'utf8'); }
      },
      crypto: {
        md5: function (str) { return pureMd5(String(str)); },
        randomBytes: function (size) {
          var out = new Uint8Array(size);
          for (var i = 0; i < size; i++) out[i] = Math.floor(Math.random() * 256);
          return out;
        },
        aesEncrypt: function () { return new Uint8Array(0); },
        rsaEncrypt: function () { return new Uint8Array(0); }
      },
      zlib: {
        inflate: function (buf) { return Promise.resolve(buf); },
        deflate: function (buf) { return Promise.resolve(buf); }
      }
    }
  };

  globalThis.lx = lx;
  window.lx = lx;

  // 原生调用脚本的 request handler（取流）。结果通过 invokeResult 回传。
  window.__lxInvokeRequest = function (requestId, payloadJson) {
    var payload;
    try { payload = JSON.parse(payloadJson); }
    catch (e) {
      native('invokeResult', [requestId, JSON.stringify({ error: 'payload parse failed' })]);
      return;
    }
    if (!requestHandler) {
      native('invokeResult', [requestId, JSON.stringify({ error: 'no request handler' })]);
      return;
    }
    try {
      var ret = requestHandler(payload);
      if (ret && typeof ret.then === 'function') {
        ret.then(function (url) {
          native('invokeResult', [requestId, JSON.stringify({ url: String(url || '') })]);
        }, function (err) {
          native('invokeResult', [requestId, JSON.stringify({ error: String((err && err.message) || err) })]);
        });
      } else {
        native('invokeResult', [requestId, JSON.stringify({ url: String(ret || '') })]);
      }
    } catch (e) {
      native('invokeResult', [requestId, JSON.stringify({ error: String((e && e.message) || e) })]);
    }
  };

  window.__lxHasHandler = function () { return !!requestHandler; };
  window.__lxGetInited = function () { return initedPayload ? JSON.stringify(initedPayload) : ''; };

  window.__lxReset = function (metaJson) {
    requestHandler = null;
    initedPayload = null;
    try {
      var m = JSON.parse(metaJson || '{}');
      lx.currentScriptInfo = {
        name: m.name || '',
        description: m.description || '',
        version: m.version || '',
        author: m.author || '',
        homepage: m.homepage || '',
        rawScript: ''
      };
    } catch (e) {}
  };

  window.onerror = function (msg, src, line, col, err) {
    native('scriptError', [String(msg || '') + (line ? (' @' + line + ':' + col) : '')]);
    return false;
  };
})();
