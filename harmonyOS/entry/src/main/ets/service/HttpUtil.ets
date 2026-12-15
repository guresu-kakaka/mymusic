import { http } from '@kit.NetworkKit';

export interface HttpTextResponse {
  statusCode: number;
  body: string;
  headers: Record<string, string>;
}

const DEFAULT_UA =
  'Mozilla/5.0 (Linux; HarmonyOS 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

export async function httpRequestText(
  url: string,
  method: http.RequestMethod = http.RequestMethod.GET,
  extraHeaders?: Record<string, string>,
  extraData?: string,
  timeoutMs: number = 10000,
  maxRedirects?: number
): Promise<HttpTextResponse> {
  const client = http.createHttp();
  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_UA,
  };
  if (extraHeaders) {
    const keys = Object.keys(extraHeaders);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      headers[k] = extraHeaders[k];
    }
  }

  try {
    const options: http.HttpRequestOptions = {
      method: method,
      header: headers,
      extraData: extraData,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      expectDataType: http.HttpDataType.STRING,
    };
    // 传入 0 可禁用自动跟随，便于读取 302 Location（短链展开）。
    if (maxRedirects !== undefined) {
      options.maxRedirects = maxRedirects;
    }
    const res = await client.request(url, options);

    const outHeaders: Record<string, string> = {};
    if (res.header && typeof res.header === 'object') {
      const rawObj = res.header as Record<string, Object>;
      const hKeys = Object.keys(rawObj);
      for (let i = 0; i < hKeys.length; i++) {
        const hk = hKeys[i];
        outHeaders[hk.toLowerCase()] = String(rawObj[hk]);
      }
    }

    const bodyText = typeof res.result === 'string' ? res.result : JSON.stringify(res.result ?? '');
    return {
      statusCode: res.responseCode,
      body: bodyText,
      headers: outHeaders,
    };
  } finally {
    client.destroy();
  }
}

export function upgradeHttps(url: string): string {
  if (!url) {
    return '';
  }
  const trimmed = url.trim();
  if (trimmed.startsWith('http://')) {
    return 'https://' + trimmed.substring(7);
  }
  return trimmed;
}

function readHeaderCI(obj: Record<string, Object>, name: string): string {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === name.toLowerCase()) {
      return String(obj[keys[i]]);
    }
  }
  return '';
}

// 只取第一跳 3xx 的 Location，用于展开分享短链。
// 兼容三种实现：maxRedirects=0 正常返回 302、headersReceive 事件逐跳回调、
// 以及重定向超限时以 2300047 reject（事件通常已先触发）。
export async function httpResolveRedirect(
  url: string,
  extraHeaders?: Record<string, string>,
  timeoutMs: number = 8000
): Promise<string> {
  const client = http.createHttp();
  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_UA,
  };
  if (extraHeaders) {
    const keys = Object.keys(extraHeaders);
    for (let i = 0; i < keys.length; i++) {
      headers[keys[i]] = extraHeaders[keys[i]];
    }
  }

  let location = '';
  const pickFrom = (raw: Object | null | undefined): void => {
    if (!raw || location) {
      return;
    }
    const obj = raw as Record<string, Object>;
    let loc = readHeaderCI(obj, 'location');
    if (!loc) {
      const inner = obj['header'] ?? obj['headers'];
      if (inner && typeof inner === 'object') {
        loc = readHeaderCI(inner as Record<string, Object>, 'location');
      }
    }
    if (loc) {
      location = loc;
    }
  };

  const onHeaders = (data: Object): void => {
    pickFrom(data);
  };
  client.on('headersReceive', onHeaders);

  try {
    const res = await client.request(url, {
      method: http.RequestMethod.GET,
      header: headers,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      expectDataType: http.HttpDataType.STRING,
      maxRedirects: 0,
    });
    if (!location) {
      pickFrom(res.header as Object);
    }
  } catch (e) {
    if (!location) {
      const err = e as Record<string, Object>;
      pickFrom(err['header'] as Object);
      pickFrom(err['headers'] as Object);
      pickFrom(err['data'] as Object);
      if (!location && err['message']) {
        const m = String(err['message']).match(/https?:\/\/[^\s"'<>]+/i);
        if (m) {
          location = m[0];
        }
      }
    }
  } finally {
    client.off('headersReceive', onHeaders);
    client.destroy();
  }
  return location;
}
