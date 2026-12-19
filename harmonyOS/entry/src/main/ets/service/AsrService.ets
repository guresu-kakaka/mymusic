import { i18n } from './I18n';
import { http } from '@kit.NetworkKit';
import { util } from '@kit.ArkTS';
import { AppSettings, BilingualSubtitleLine, PodcastLanguage, TrackItem } from '../model/Types';
import { translateLineToZh } from './PodcastService';

interface GroqSegment {
  start: number;
  end: number;
  text: string;
}

interface GroqError {
  message?: string;
  type?: string;
  code?: string;
}

interface GroqTranscriptionResp {
  text?: string;
  segments?: GroqSegment[];
  error?: GroqError;
}

const BATCH = 4;

function guessAudioExt(url: string): string {
  const clean = url.split('?')[0].split('#')[0];
  const m = clean.match(/\.([a-zA-Z0-9]{2,4})$/);
  if (m) {
    const ext = m[1].toLowerCase();
    if (['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac', 'webm', 'mp4', 'mpeg', 'mpga'].includes(ext)) {
      return ext;
    }
  }
  return 'mp3';
}

// 无逐句时间戳的服务（如硅基 SenseVoice）：按句末标点切分，再按总时长均分。
function splitSentences(raw: string): string[] {
  return raw
    .split(/(?<=[。！？!?；;])\s*|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function downloadAudioBytes(url: string): Promise<ArrayBuffer> {
  const client = http.createHttp();
  try {
    const res = await client.request(url, {
      method: http.RequestMethod.GET,
      connectTimeout: 30000,
      readTimeout: 180000,
      expectDataType: http.HttpDataType.ARRAY_BUFFER,
    });
    if (res.responseCode < 200 || res.responseCode >= 300) {
      throw new Error(i18n.format($r('app.string.asr_001'), res.responseCode));
    }
    const buf = res.result as ArrayBuffer;
    if (!buf || buf.byteLength === 0) {
      throw new Error(i18n.str($r('app.string.asr_002')));
    }
    return buf;
  } finally {
    client.destroy();
  }
}

function buildMultipartBody(
  fields: Record<string, string>,
  fileField: string,
  filename: string,
  contentType: string,
  fileBytes: Uint8Array,
  boundary: string
): Uint8Array {
  const encoder = new util.TextEncoder();
  const crlf = '\r\n';
  const chunks: Uint8Array[] = [];
  let total = 0;

  const pushText = (text: string): void => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    total += bytes.length;
  };

  const keys = Object.keys(fields);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    pushText(`--${boundary}${crlf}`);
    pushText(`Content-Disposition: form-data; name="${key}"${crlf}${crlf}`);
    pushText(`${fields[key]}${crlf}`);
  }

  pushText(`--${boundary}${crlf}`);
  pushText(`Content-Disposition: form-data; name="${fileField}"; filename="${filename}"${crlf}`);
  pushText(`Content-Type: ${contentType}${crlf}${crlf}`);
  chunks.push(fileBytes);
  total += fileBytes.length;
  pushText(`${crlf}--${boundary}--${crlf}`);

  const out = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return out;
}

async function uploadTranscription(
  baseUrl: string,
  apiKey: string,
  model: string,
  language: PodcastLanguage,
  filename: string,
  fileBytes: Uint8Array,
  provider: string
): Promise<GroqTranscriptionResp> {
  const boundary = `----DoubaoASR${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const fields: Record<string, string> = {
    'model': model,
  };
  // 硅基 SenseVoice 等仅支持普通 json/text，不支持 verbose_json 与 segment 时间戳。
  if (provider !== 'siliconflow') {
    fields['response_format'] = 'verbose_json';
    fields['timestamp_granularities[]'] = 'segment';
  }
  if (language === 'ja' || language === 'zh' || language === 'en') {
    fields['language'] = language;
  }

  const body = buildMultipartBody(
    fields,
    'file',
    filename,
    'audio/mpeg',
    fileBytes,
    boundary
  );

  const client = http.createHttp();
  try {
    const res = await client.request(`${baseUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
      method: http.RequestMethod.POST,
      header: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      extraData: body.buffer as ArrayBuffer,
      connectTimeout: 30000,
      readTimeout: 300000,
      expectDataType: http.HttpDataType.STRING,
    });

    const text = typeof res.result === 'string' ? res.result : JSON.stringify(res.result ?? '');

    if (res.responseCode === 401 || res.responseCode === 403) {
      throw new Error(i18n.str($r('app.string.asr_003')));
    }
    if (res.responseCode === 413) {
      throw new Error(i18n.str($r('app.string.asr_004')));
    }
    if (res.responseCode === 429) {
      throw new Error(i18n.str($r('app.string.asr_005')));
    }
    if (res.responseCode < 200 || res.responseCode >= 300) {
      let message = i18n.format($r('app.string.asr_006'), res.responseCode);
      try {
        const parsed = JSON.parse(text) as GroqTranscriptionResp;
        if (parsed.error?.message) {
          message = parsed.error.message;
        }
      } catch {
        // 保留默认错误文案。
      }
      throw new Error(message);
    }

    return JSON.parse(text) as GroqTranscriptionResp;
  } finally {
    client.destroy();
  }
}

/**
 * 下载整集音频 → Groq Whisper 生成带时间轴的原文 → 并发翻译为中文。
 * 结果按单集缓存；这是“先转写、后逐句同步”，不是播放时实时识别。
 */
export async function transcribePodcastAudio(
  track: TrackItem,
  settings: AppSettings,
  onStatus?: (msg: string) => void
): Promise<BilingualSubtitleLine[]> {
  const apiKey = (settings.asrApiKey || '').trim();
  if (!apiKey) {
    throw new Error(i18n.str($r('app.string.asr_007')));
  }
  const provider = (settings.asrProvider || 'groq').trim();
  let baseUrl = (settings.asrBaseUrl || '').trim();
  let model = (settings.asrModel || '').trim();
  if (!baseUrl) {
    baseUrl = provider === 'siliconflow'
      ? 'https://api.siliconflow.cn/v1'
      : 'https://api.groq.com/openai/v1';
  }
  if (!model) {
    model = provider === 'siliconflow'
      ? 'FunAudioLLM/SenseVoiceSmall'
      : 'whisper-large-v3-turbo';
  }

  if (!track.audioUrl) {
    throw new Error(i18n.str($r('app.string.asr_008')));
  }

  onStatus?.(i18n.str($r('app.string.asr_009')));
  const audioBuffer = await downloadAudioBytes(track.audioUrl);
  const sizeMb = audioBuffer.byteLength / 1024 / 1024;

  onStatus?.(i18n.format($r('app.string.asr_010'), sizeMb.toFixed(1)));
  const resp = await uploadTranscription(
    baseUrl,
    apiKey,
    model,
    track.language ?? 'en',
    `${track.id}.${guessAudioExt(track.audioUrl)}`,
    new Uint8Array(audioBuffer),
    provider
  );

  let segments: GroqSegment[] = [];
  let estimatedTimeline = false;
  if (resp.segments && resp.segments.length > 0) {
    segments = resp.segments
      .map((s: GroqSegment): GroqSegment => ({
        start: s.start,
        end: s.end,
        text: (s.text || '').trim(),
      }))
      .filter((s: GroqSegment): boolean => s.text.length > 0);
  } else if (resp.text && resp.text.trim().length > 0) {
    const sentences = splitSentences(resp.text);
    if (sentences.length > 1 && track.durationMs > 0) {
      const stepSec = track.durationMs / 1000 / sentences.length;
      segments = sentences.map((t: string, i: number): GroqSegment => ({
        start: i * stepSec,
        end: (i + 1) * stepSec,
        text: t,
      }));
      estimatedTimeline = true;
    } else {
      segments = [{
        start: 0,
        end: track.durationMs > 0 ? track.durationMs / 1000 : 0,
        text: resp.text.trim(),
      }];
    }
  }

  if (segments.length === 0) {
    throw new Error(i18n.str($r('app.string.asr_011')));
  }

  onStatus?.(i18n.format($r('app.string.asr_012'), segments.length));
  const lines: BilingualSubtitleLine[] = [];
  for (let start = 0; start < segments.length; start += BATCH) {
    const end = Math.min(start + BATCH, segments.length);
    const tasks: Promise<void>[] = [];
    for (let i = start; i < end; i++) {
      const idx = i;
      tasks.push((async () => {
        const zh = await translateLineToZh(segments[idx].text, track.language ?? 'en', settings);
        lines[idx] = {
          timeMs: Math.max(0, Math.round(segments[idx].start * 1000)),
          original: segments[idx].text,
          translated: zh,
          source: 'asr',
          estimated: estimatedTimeline ? true : undefined,
        };
      })());
    }
    await Promise.all(tasks);
    onStatus?.(i18n.format($r('app.string.asr_013'), end, segments.length));
  }

  return lines;
}
