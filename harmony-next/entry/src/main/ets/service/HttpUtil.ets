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
  timeoutMs: number = 10000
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
    const res = await client.request(url, {
      method: method,
      header: headers,
      extraData: extraData,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      expectDataType: http.HttpDataType.STRING,
    });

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
