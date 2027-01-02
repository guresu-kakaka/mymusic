import http from 'http';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

interface ProxyEntry {
  kind: 'remote' | 'file';
  target: string;
  headers?: Record<string, string>;
  backupUrls?: string[];
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.m4s': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
};

/**
 * Localhost HTTP proxy that serves BOTH remote streams and local audio files with
 * `Access-Control-Allow-Origin: *` and HTTP Range support.
 * This allows `<audio crossOrigin="anonymous">` + Web Audio API `AnalyserNode` FFT
 * spectrum visualization to work reliably on 100% of tracks without CORS tainting.
 */
export class LocalAudioProxy {
  private server: http.Server | null = null;
  private port = 0;
  private entries = new Map<string, ProxyEntry>();
  private seq = 0;

  async start(): Promise<number> {
    if (this.server && this.port > 0) return this.port;

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
          this.server = server;
          resolve(this.port);
        } else {
          reject(new Error('Failed to bind local audio proxy port'));
        }
      });
    });
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
    }
  }

  registerRemote(
    url: string,
    headers?: Record<string, string>,
    backupUrls?: string[]
  ): string {
    const token = `r_${++this.seq}_${Date.now().toString(36)}`;
    this.entries.set(token, { kind: 'remote', target: url, headers, backupUrls });
    this.pruneOld();
    return `http://127.0.0.1:${this.port}/stream/${token}`;
  }

  registerFile(filePath: string): string {
    const token = `f_${++this.seq}_${Date.now().toString(36)}`;
    this.entries.set(token, { kind: 'file', target: filePath });
    this.pruneOld();
    return `http://127.0.0.1:${this.port}/stream/${token}`;
  }

  private pruneOld(): void {
    if (this.entries.size > 160) {
      const keys = Array.from(this.entries.keys());
      for (const k of keys.slice(0, keys.length - 100)) {
        this.entries.delete(k);
      }
    }
  }

  private setCorsHeaders(res: http.ServerResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Accept-Ranges, Content-Type'
    );
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    const match = urlObj.pathname.match(/^\/stream\/([a-zA-Z0-9_-]+)$/);
    if (!match) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const entry = this.entries.get(match[1]);
    if (!entry) {
      res.writeHead(404);
      res.end('Stream Expired');
      return;
    }

    if (entry.kind === 'file') {
      this.serveFile(entry.target, req, res);
      return;
    }

    await this.serveRemote(entry.target, entry.headers, entry.backupUrls, req, res);
  }

  private serveFile(filePath: string, req: http.IncomingMessage, res: http.ServerResponse): void {
    try {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('File Missing');
        return;
      }
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_BY_EXT[ext] || 'audio/mpeg';
      const rangeHeader = req.headers.range;

      if (rangeHeader) {
        const m = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        const start = m && m[1] ? parseInt(m[1], 10) : 0;
        const end = m && m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Type': mime,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${start}-${end}/${total}`,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Type': mime,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(total),
        });
        fs.createReadStream(filePath).pipe(res);
      }
    } catch {
      if (!res.headersSent) {
        res.writeHead(500);
        res.end('File Stream Error');
      }
    }
  }

  private inferAudioMime(targetUrl: string, rawContentType: string | null): string {
    // Bilibili DASH audio (.m4s) is pure AAC-LC inside ISO BMFF MP4, but CDN labels it video/mp4 or octet-stream;
    // normalize to audio/mp4 so Chromium <audio> decodes & seeks cleanly!
    if (/\.m4s(\?|$)/i.test(targetUrl) || /bilivideo\./i.test(targetUrl)) {
      return 'audio/mp4';
    }
    const raw = (rawContentType || '').toLowerCase().split(';')[0].trim();
    if (raw.startsWith('audio/')) {
      return raw === 'audio/x-aac' ? 'audio/aac' : raw;
    }
    try {
      const ext = path.extname(new URL(targetUrl).pathname).toLowerCase();
      if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
    } catch {
      // ignore URL parse error
    }
    return 'audio/mpeg';
  }

  private async serveRemote(
    targetUrl: string,
    customHeaders: Record<string, string> | undefined,
    backupUrls: string[] | undefined,
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const controller = new AbortController();
    // IMPORTANT: listen to `res` close (NOT `req` close!), because in Node 16+ `req` emits 'close'
    // immediately once GET headers finish parsing, which would prematurely abort upstream streaming!
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      ...(customHeaders || {}),
    };
    if (req.headers.range) {
      headers.Range = req.headers.range;
    }

    const candidates = [targetUrl, ...(backupUrls || [])].filter(Boolean);
    let upstream: Response | null = null;
    let usedUrl = targetUrl;

    for (const candidateUrl of candidates) {
      try {
        const resp = await fetch(candidateUrl, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers,
          redirect: 'follow',
          signal: controller.signal,
        });
        if (resp.status >= 200 && resp.status < 400) {
          upstream = resp;
          usedUrl = resp.url || candidateUrl;
          break;
        }
        if (candidateUrl === candidates[candidates.length - 1]) {
          upstream = resp;
          usedUrl = resp.url || candidateUrl;
        }
      } catch {
        if (controller.signal.aborted) return;
      }
    }

    if (!upstream) {
      if (!res.headersSent) {
        res.writeHead(502);
        res.end('Upstream Audio Proxy Error');
      }
      return;
    }

    try {
      const normalizedCt = this.inferAudioMime(
        usedUrl,
        upstream.headers.get('content-type')
      );
      const outHeaders: Record<string, string> = {
        'Content-Type': normalizedCt,
        'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes',
      };
      const contentLen = upstream.headers.get('content-length');
      if (contentLen) outHeaders['Content-Length'] = contentLen;
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) outHeaders['Content-Range'] = contentRange;

      res.writeHead(upstream.status, outHeaders);
      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.writeHead(502);
        res.end('Upstream Audio Proxy Error');
      }
    }
  }
}

export const localAudioProxy = new LocalAudioProxy();
