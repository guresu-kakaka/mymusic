import {
  AppSettings,
  BilingualSubtitleLine,
  LocalTrack,
  PodcastLanguage,
  PodcastTranscriptLink,
  PodcastTranscriptRecord,
} from '@/types';
import { PodcastRepo } from '@/db/podcastRepo';
import {
  parseTranscriptDocument,
  RawTranscriptCue,
  stripHtmlTags,
} from './rssParser';

export interface PodcastExtraPayload {
  isPodcast?: boolean;
  audioUrl?: string;
  language?: PodcastLanguage;
  feedId?: string;
  feedTitle?: string;
  description?: string;
  pubDateMs?: number;
  transcripts?: PodcastTranscriptLink[];
}

export function extractPodcastExtra(track: LocalTrack | null): PodcastExtraPayload | null {
  if (!track || track.pluginId !== 'builtin_podcast') return null;
  if (!track.extraJson) return { isPodcast: true };
  try {
    return JSON.parse(track.extraJson) as PodcastExtraPayload;
  } catch {
    return { isPodcast: true };
  }
}

/**
 * Translate an array of English/Japanese sentences into Simplified Chinese using
 * free public endpoints (Google gtx client endpoint -> MyMemory fallback),
 * batched to minimize round trips and preserve exact 1-to-1 line alignment.
 */
export async function translateLinesToChinese(
  lines: string[],
  sourceLang: PodcastLanguage,
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  if (lines.length === 0) return [];
  if (sourceLang === 'zh') {
    onProgress?.(lines.length, lines.length);
    return lines.map((l) => l.replace(/\s+/g, ' ').trim());
  }
  const sl = sourceLang === 'ja' ? 'ja' : sourceLang === 'en' ? 'en' : 'auto';
  const results: string[] = new Array(lines.length).fill('');

  // Group lines into ~1200-char chunks using an unambiguous separator
  const SEP = '\n[[[LSEP]]]\n';
  const chunks: Array<{ indices: number[]; texts: string[] }> = [];
  let curIndices: number[] = [];
  let curTexts: string[] = [];
  let curLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].replace(/\s+/g, ' ').trim();
    if (curLen + t.length > 1100 && curTexts.length > 0) {
      chunks.push({ indices: curIndices, texts: curTexts });
      curIndices = [];
      curTexts = [];
      curLen = 0;
    }
    curIndices.push(i);
    curTexts.push(t);
    curLen += t.length + SEP.length;
  }
  if (curTexts.length > 0) {
    chunks.push({ indices: curIndices, texts: curTexts });
  }

  let completed = 0;
  for (const chunk of chunks) {
    const joined = chunk.texts.join(SEP);
    let translatedParts: string[] | null = null;

    // 1. Primary: Google Translate keyless client=gtx endpoint (fast, supports EN->ZH and JA->ZH)
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=zh-CN&dt=t&q=${encodeURIComponent(
        joined
      )}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as unknown[];
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const fullTranslated = (data[0] as unknown[])
            .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
            .join('');
          const split = fullTranslated.split(/\[\[\[\s*LSEP\s*\]\]\]/i);
          if (split.length === chunk.texts.length) {
            translatedParts = split.map((s) => s.trim());
          }
        }
      }
    } catch {
      // Fall through to per-line or MyMemory
    }

    // 2. Fallback: translate line-by-line via MyMemory free API if batch separator drifted
    if (!translatedParts) {
      translatedParts = [];
      const pair = `${sl === 'ja' ? 'ja' : 'en'}|zh-CN`;
      for (const text of chunk.texts) {
        let zh = '';
        try {
          const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=zh-CN&dt=t&q=${encodeURIComponent(
            text
          )}`;
          const gr = await fetch(gUrl);
          if (gr.ok) {
            const gd = (await gr.json()) as unknown[];
            if (Array.isArray(gd) && Array.isArray(gd[0])) {
              zh = (gd[0] as unknown[])
                .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
                .join('')
                .trim();
            }
          }
        } catch {
          // Try MyMemory next
        }
        if (!zh) {
          try {
            const mUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
              text.slice(0, 480)
            )}&langpair=${encodeURIComponent(pair)}`;
            const mr = await fetch(mUrl);
            if (mr.ok) {
              const md = (await mr.json()) as {
                responseData?: { translatedText?: string };
              };
              zh = (md.responseData?.translatedText || '').trim();
            }
          } catch {
            // Keep original fallback
          }
        }
        translatedParts.push(zh || text);
      }
    }

    for (let k = 0; k < chunk.indices.length; k++) {
      results[chunk.indices[k]] = translatedParts[k] || chunk.texts[k];
    }
    completed += chunk.indices.length;
    onProgress?.(completed, lines.length);
  }

  return results;
}

/**
 * Transcribe podcast audio via OpenAI/Groq-compatible Whisper API (`verbose_json`)
 * returning timed original-language segments.
 */
async function transcribeAudioViaWhisper(
  audioUrl: string,
  language: PodcastLanguage,
  settings: AppSettings,
  onStatus?: (msg: string) => void
): Promise<RawTranscriptCue[]> {
  const apiKey = settings.asrApiKey.trim();
  if (!apiKey) {
    throw new Error('未配置语音转写 API Key');
  }

  const baseUrl = (
    settings.asrBaseUrl.trim() ||
    (settings.asrProvider === 'openai'
      ? 'https://api.openai.com/v1'
      : 'https://api.groq.com/openai/v1')
  ).replace(/\/+$/, '');
  const model =
    settings.asrModel.trim() ||
    (settings.asrProvider === 'openai' ? 'whisper-1' : 'whisper-large-v3-turbo');

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const FileSystem = require('expo-file-system') as typeof import('expo-file-system');
  const tmpPath = `${FileSystem.cacheDirectory}pod_asr_${Date.now()}.mp3`;

  onStatus?.('正在下载播客音频以进行 AI 语音识别...');
  try {
    // Download first ~18MB max via Range header if server supports it (Whisper upload limit is 25MB)
    const dl = await FileSystem.downloadAsync(audioUrl, tmpPath, {
      headers: {
        Range: 'bytes=0-18874368',
        'User-Agent': 'LuminaMusic/1.1',
      },
    });
    if (dl.status < 200 || dl.status >= 300) {
      // Retry without Range header for hosts that reject partial content
      const retry = await FileSystem.downloadAsync(audioUrl, tmpPath, {
        headers: { 'User-Agent': 'LuminaMusic/1.1' },
      });
      if (retry.status < 200 || retry.status >= 300) {
        throw new Error(`音频下载失败 (${retry.status})`);
      }
    }

    onStatus?.('正在调用 Whisper AI 识别英文/日语语音时间轴...');
    const params: Record<string, string> = {
      model,
      response_format: 'verbose_json',
    };
    if (language === 'en' || language === 'ja' || language === 'zh') {
      params.language = language;
    }

    const uploadRes = await FileSystem.uploadAsync(
      `${baseUrl}/audio/transcriptions`,
      tmpPath,
      {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: 'audio/mpeg',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        parameters: params,
      }
    );

    if (uploadRes.status < 200 || uploadRes.status >= 300) {
      throw new Error(`Whisper 转写失败 (${uploadRes.status}): ${uploadRes.body.slice(0, 140)}`);
    }

    const parsed = JSON.parse(uploadRes.body) as {
      text?: string;
      segments?: Array<{ start?: number; end?: number; text?: string }>;
    };

    if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
      return parsed.segments
        .map((s) => ({
          timeMs: Math.round((s.start ?? 0) * 1000),
          endMs: s.end !== undefined ? Math.round(s.end * 1000) : undefined,
          text: (s.text || '').trim(),
        }))
        .filter((c) => c.text.length > 0);
    }

    if (parsed.text) {
      return parseTranscriptDocument(parsed.text, 'text/plain');
    }
    return [];
  } finally {
    try {
      await FileSystem.deleteAsync(tmpPath, { idempotent: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Full hybrid podcast audio translation pipeline:
 * 1. Check local SQLite cache (instant if already translated).
 * 2. If RSS carries <podcast:transcript>, fetch & translate free (zero API key).
 * 3. Else if user configured Groq / OpenAI Whisper API Key, transcribe audio -> translate.
 * 4. Else translate episode title & description into readable bilingual cards with guidance.
 */
export async function generateBilingualPodcastTranscript(params: {
  track: LocalTrack;
  settings: AppSettings;
  forceRefresh?: boolean;
  onStatus?: (msg: string) => void;
}): Promise<PodcastTranscriptRecord> {
  const { track, settings, forceRefresh, onStatus } = params;
  const extra = extractPodcastExtra(track);
  const language: PodcastLanguage = extra?.language || 'en';

  if (!forceRefresh) {
    const cached = await PodcastRepo.getTranscript(track.id);
    if (cached && cached.lines.length > 0) {
      return cached;
    }
  }

  let rawCues: RawTranscriptCue[] = [];
  let sourceKind: PodcastTranscriptRecord['sourceKind'] = 'summary_fallback';

  // Tier 1: Native RSS <podcast:transcript> (SRT / VTT / JSON)
  const trLinks = extra?.transcripts ?? [];
  if (trLinks.length > 0) {
    onStatus?.('检测到播客原生字幕轨，正在下载解析...');
    // Prefer VTT / SRT / JSON
    const sorted = [...trLinks].sort((a, b) => {
      const score = (t: string) =>
        t.includes('vtt') ? 3 : t.includes('srt') ? 2 : t.includes('json') ? 1 : 0;
      return score(b.type) - score(a.type);
    });
    for (const link of sorted) {
      try {
        const resp = await fetch(link.url);
        if (!resp.ok) continue;
        const body = await resp.text();
        const cues = parseTranscriptDocument(body, link.type);
        if (cues.length > 0) {
          rawCues = cues.slice(0, 260);
          sourceKind = 'rss_transcript';
          break;
        }
      } catch {
        // Try next transcript link
      }
    }
  }

  // Tier 2: Whisper AI Audio Transcription (when user configured Groq/OpenAI/Custom Key)
  if (rawCues.length === 0 && settings.asrApiKey.trim() && extra?.audioUrl) {
    const cues = await transcribeAudioViaWhisper(
      extra.audioUrl,
      language,
      settings,
      onStatus
    );
    if (cues.length > 0) {
      rawCues = cues.slice(0, 320);
      sourceKind = 'whisper_asr';
    }
  }

  // Tier 3: Zero-key fallback — translate episode title & detailed show notes into bilingual segments
  if (rawCues.length === 0) {
    onStatus?.('正在免费翻译本期节目标题与内容摘要...');
    const summaryText = stripHtmlTags(extra?.description || '').trim();
    const sentences = [
      track.title,
      ...summaryText
        .split(/(?<=[.!?。！？])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 3),
    ].slice(0, 40);

    const stepMs =
      track.durationMs > 0 && sentences.length > 1
        ? Math.floor(track.durationMs / sentences.length)
        : 10000;

    rawCues = sentences.map((text, idx) => ({
      timeMs: idx * stepMs,
      text,
    }));
    sourceKind = 'summary_fallback';
  }

  // Translate all original lines to Simplified Chinese
  onStatus?.(`正在将 ${rawCues.length} 句${language === 'ja' ? '日语' : '英语'}翻译为双语对照...`);
  const translatedList = await translateLinesToChinese(
    rawCues.map((c) => c.text),
    language,
    (done, total) => {
      onStatus?.(`双语翻译中 ${done} / ${total}...`);
    }
  );

  const bilingualLines: BilingualSubtitleLine[] = rawCues.map((cue, idx) => ({
    timeMs: cue.timeMs,
    endMs: cue.endMs,
    original: cue.text,
    translated: translatedList[idx] || cue.text,
  }));

  const record: PodcastTranscriptRecord = {
    episodeId: track.id,
    language,
    sourceKind,
    lines: bilingualLines,
    updatedAt: Date.now(),
  };

  await PodcastRepo.saveTranscript(record);
  return record;
}
