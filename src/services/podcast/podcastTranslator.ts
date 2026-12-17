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

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isInvalidMyMemoryText(text: string): boolean {
  const upper = text.toUpperCase();
  return (
    !text.trim() ||
    upper.includes('MYMEMORY WARNING') ||
    upper.includes('QUERY LENGTH LIMIT') ||
    upper.includes('PLEASE SELECT TWO DISTINCT LANGUAGES')
  );
}

/**
 * Merge overly fragmented Whisper / VTT sub-clauses into natural complete sentences
 * while preserving exact start/end timestamps. Greatly improves translation context accuracy.
 */
export function mergeFragmentedCues(
  cues: RawTranscriptCue[],
  language: PodcastLanguage
): RawTranscriptCue[] {
  if (cues.length <= 1) return cues;
  const maxChars = language === 'ja' ? 75 : 150;
  const sentenceEndRe = /[.!?。！？…]$/;

  const merged: RawTranscriptCue[] = [];
  let cur: RawTranscriptCue = {
    timeMs: cues[0].timeMs,
    endMs: cues[0].endMs,
    text: cues[0].text.replace(/\s+/g, ' ').trim(),
  };

  for (let i = 1; i < cues.length; i++) {
    const next = cues[i];
    const nextText = next.text.replace(/\s+/g, ' ').trim();
    if (!nextText) continue;

    const prevEnd = cur.endMs ?? cur.timeMs + 3000;
    const gapMs = next.timeMs - prevEnd;
    const combinedLen = cur.text.length + 1 + nextText.length;
    const combinedDur = (next.endMs ?? next.timeMs + 3000) - cur.timeMs;

    const shouldMerge =
      !sentenceEndRe.test(cur.text) &&
      gapMs >= -500 &&
      gapMs <= 1200 &&
      combinedLen <= maxChars &&
      combinedDur <= 12000;

    if (shouldMerge) {
      const joiner = language === 'ja' ? '' : ' ';
      cur = {
        timeMs: cur.timeMs,
        endMs: next.endMs ?? cur.endMs,
        text: `${cur.text}${joiner}${nextText}`.trim(),
      };
    } else {
      merged.push(cur);
      cur = {
        timeMs: next.timeMs,
        endMs: next.endMs,
        text: nextText,
      };
    }
  }
  if (cur.text) {
    merged.push(cur);
  }
  return merged;
}

/**
 * Translate an array of English/Japanese sentences into natural Simplified Chinese
 * using contextual LLM batching when an API key is configured, or safe-length
 * Google GTX + MyMemory fallback, guaranteeing strict 1-to-1 line alignment.
 */
export async function translateLinesToChinese(
  lines: string[],
  sourceLang: PodcastLanguage,
  onProgress?: (done: number, total: number) => void,
  settings?: AppSettings
): Promise<string[]> {
  if (lines.length === 0) return [];
  if (sourceLang === 'zh') {
    onProgress?.(lines.length, lines.length);
    return lines.map((l) => l.replace(/\s+/g, ' ').trim());
  }

  const sl = sourceLang === 'ja' ? 'ja' : sourceLang === 'en' ? 'en' : 'auto';
  const results: string[] = new Array(lines.length).fill('');

  // Path A: Contextual LLM translation via user's configured Groq / OpenAI key (most accurate!)
  const apiKey = settings?.asrApiKey?.trim();
  const baseUrl = (settings?.asrBaseUrl?.trim() || '').replace(/\/+$/, '');
  if (apiKey && baseUrl) {
    const chatModel =
      baseUrl.includes('groq.com')
        ? 'llama-3.3-70b-versatile'
        : baseUrl.includes('openai.com')
          ? 'gpt-4o-mini'
          : '';
    if (chatModel) {
      const BATCH_SIZE = 18;
      let llmCompleted = 0;
      let llmFailed = false;

      for (let start = 0; start < lines.length; start += BATCH_SIZE) {
        const slice = lines.slice(start, start + BATCH_SIZE).map((s) =>
          s.replace(/\s+/g, ' ').trim()
        );
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 18000);
          let resp: Response;
          try {
            resp = await fetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              signal: controller.signal,
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model: chatModel,
                temperature: 0.2,
                response_format: { type: 'json_object' },
                messages: [
                  {
                    role: 'system',
                    content:
                      '你是专业播客双语字幕译者。请把输入的 JSON 数组逐条翻译为自然流畅的简体中文，保留专有名词准确度与口语语境。严格返回 JSON 对象 {"translations": [...]}，数组长度与顺序必须与输入完全一致。',
                  },
                  {
                    role: 'user',
                    content: JSON.stringify({ items: slice }),
                  },
                ],
              }),
            });
          } finally {
            clearTimeout(timer);
          }

          if (!resp.ok) {
            llmFailed = true;
            break;
          }
          const json = (await resp.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const rawContent = json.choices?.[0]?.message?.content || '';
          const parsed = JSON.parse(rawContent) as { translations?: unknown[] };
          if (
            Array.isArray(parsed.translations) &&
            parsed.translations.length === slice.length
          ) {
            for (let k = 0; k < slice.length; k++) {
              const zh = String(parsed.translations[k] ?? '').trim();
              results[start + k] = zh || slice[k];
            }
            llmCompleted += slice.length;
            onProgress?.(llmCompleted, lines.length);
          } else {
            // Fall back to Google GTX for this specific batch only
            const batchFallback = await translateLinesViaPublicEndpoints(slice, sl);
            for (let k = 0; k < slice.length; k++) {
              results[start + k] = batchFallback[k] || slice[k];
            }
            llmCompleted += slice.length;
            onProgress?.(llmCompleted, lines.length);
          }
        } catch {
          llmFailed = true;
          break;
        }
      }

      if (!llmFailed) {
        return results;
      }
    }
  }

  // Path B: Public free translation (Google GTX safe-length batches + clean MyMemory fallback)
  return translateLinesViaPublicEndpoints(lines, sl, onProgress);
}

async function translateSingleLinePublic(text: string, sl: string): Promise<string> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  try {
    const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=zh-CN&dt=t&q=${encodeURIComponent(
      clean
    )}`;
    const gr = await fetchWithTimeout(gUrl, 9000);
    if (gr.ok) {
      const gd = (await gr.json()) as unknown[];
      if (Array.isArray(gd) && Array.isArray(gd[0])) {
        const zh = (gd[0] as unknown[])
          .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
          .join('')
          .trim();
        if (zh) return zh;
      }
    }
  } catch {
    // Fall through to MyMemory
  }

  try {
    const pair = `${sl === 'ja' ? 'ja' : 'en'}|zh-CN`;
    const mUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      clean.slice(0, 450)
    )}&langpair=${encodeURIComponent(pair)}`;
    const mr = await fetchWithTimeout(mUrl, 9000);
    if (mr.ok) {
      const md = (await mr.json()) as {
        responseData?: { translatedText?: string };
      };
      const candidate = (md.responseData?.translatedText || '').trim();
      if (candidate && !isInvalidMyMemoryText(candidate)) {
        return candidate;
      }
    }
  } catch {
    // Keep original fallback
  }

  return clean;
}

async function translateLinesViaPublicEndpoints(
  lines: string[],
  sl: string,
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const results: string[] = new Array(lines.length).fill('');
  // Keep raw chunk <= 420 chars so Japanese UTF-8 URL-encoded length stays safely under ~3800 bytes
  const SEP = '\n@@S@@\n';
  const chunks: Array<{ indices: number[]; texts: string[] }> = [];
  let curIndices: number[] = [];
  let curTexts: string[] = [];
  let curLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].replace(/\s+/g, ' ').trim();
    if ((curLen + t.length > 420 || curTexts.length >= 6) && curTexts.length > 0) {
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

    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=zh-CN&dt=t&q=${encodeURIComponent(
        joined
      )}`;
      const res = await fetchWithTimeout(url, 10000);
      if (res.ok) {
        const data = (await res.json()) as unknown[];
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const fullTranslated = (data[0] as unknown[])
            .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
            .join('');
          const split = fullTranslated.split(/@@\s*S\s*@@/i);
          if (
            split.length === chunk.texts.length &&
            split.every((part) => part.trim().length > 0)
          ) {
            translatedParts = split.map((s) => s.trim());
          }
        }
      }
    } catch {
      // Fall back to line-by-line
    }

    if (!translatedParts) {
      translatedParts = await Promise.all(
        chunk.texts.map((text) => translateSingleLinePublic(text, sl))
      );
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
 * Transcribe full-length podcast audio via sequential 12 MB HTTP Range chunks
 * to OpenAI/Groq-compatible Whisper API (`verbose_json`), accumulating exact
 * chunk durations (`parsed.duration`) so timestamps never drift or cut off at 17 min.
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
  const CHUNK_BYTES = 12 * 1024 * 1024; // 12 MB per chunk (well within 25 MB Whisper limit)
  const MAX_CHUNKS = 10; // Up to 120 MB (~2 hours of podcast audio)

  // Probe total size via HEAD when available
  let totalBytes: number | null = null;
  try {
    const headRes = await fetchWithTimeout(audioUrl, 6000);
    const cl = Number(headRes.headers.get('content-length') || '0');
    if (Number.isFinite(cl) && cl > 0) totalBytes = cl;
  } catch {
    // Proceed without pre-known totalBytes
  }

  const allCues: RawTranscriptCue[] = [];
  let cumulativeOffsetMs = 0;

  for (let chunkIdx = 0; chunkIdx < MAX_CHUNKS; chunkIdx++) {
    const startByte = chunkIdx * CHUNK_BYTES;
    if (totalBytes !== null && startByte >= totalBytes) break;
    const endByte =
      totalBytes !== null
        ? Math.min(totalBytes - 1, startByte + CHUNK_BYTES - 1)
        : startByte + CHUNK_BYTES - 1;

    const tmpPath = `${FileSystem.cacheDirectory}pod_asr_${Date.now()}_${chunkIdx}.mp3`;
    onStatus?.(
      chunkIdx === 0
        ? '正在下载第 1 段音频进行 AI 识别...'
        : `正在识别第 ${chunkIdx + 1} 段音频（已对齐 ${Math.round(cumulativeOffsetMs / 60000)} 分钟）...`
    );

    try {
      let dl = await FileSystem.downloadAsync(audioUrl, tmpPath, {
        headers: {
          Range: `bytes=${startByte}-${endByte}`,
          'User-Agent': 'LuminaMusic/1.1',
        },
      });
      if (dl.status < 200 || dl.status >= 300) {
        if (chunkIdx === 0) {
          dl = await FileSystem.downloadAsync(audioUrl, tmpPath, {
            headers: { 'User-Agent': 'LuminaMusic/1.1' },
          });
          if (dl.status < 200 || dl.status >= 300) {
            throw new Error(`音频下载失败 (${dl.status})`);
          }
        } else {
          break;
        }
      }

      const fileInfo = await FileSystem.getInfoAsync(tmpPath);
      const fileSize = fileInfo.exists && 'size' in fileInfo ? fileInfo.size : 0;
      if (fileSize < 4096) break;

      const params: Record<string, string> = {
        model,
        response_format: 'verbose_json',
        temperature: '0',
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
        if (chunkIdx === 0) {
          throw new Error(
            `Whisper 转写失败 (${uploadRes.status}): ${uploadRes.body.slice(0, 140)}`
          );
        }
        break;
      }

      const parsed = JSON.parse(uploadRes.body) as {
        text?: string;
        duration?: number;
        segments?: Array<{ start?: number; end?: number; text?: string }>;
      };

      let chunkEndSec = parsed.duration ?? 0;
      if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
        for (const s of parsed.segments) {
          const text = (s.text || '').trim();
          if (!text) continue;
          const startSec = s.start ?? 0;
          const endSec = s.end;
          if (endSec !== undefined && endSec > chunkEndSec) {
            chunkEndSec = endSec;
          }
          allCues.push({
            timeMs: cumulativeOffsetMs + Math.round(startSec * 1000),
            endMs:
              endSec !== undefined
                ? cumulativeOffsetMs + Math.round(endSec * 1000)
                : undefined,
            text,
          });
        }
      } else if (parsed.text && chunkIdx === 0) {
        return parseTranscriptDocument(parsed.text, 'text/plain');
      }

      cumulativeOffsetMs += Math.round(chunkEndSec * 1000);

      // Server returned HTTP 200 (entire file, ignoring Range) or we reached EOF
      if (dl.status === 200 || fileSize < CHUNK_BYTES * 0.92) {
        break;
      }
    } finally {
      try {
        await FileSystem.deleteAsync(tmpPath, { idempotent: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  return allCues;
}

/**
 * Full hybrid podcast audio translation pipeline:
 * 1. Check local SQLite cache (instant if already translated).
 * 2. If RSS carries <podcast:transcript>, fetch & translate free (zero API key).
 * 3. Else if user configured Groq / OpenAI Whisper API Key, transcribe full audio in 12MB chunks -> merge -> translate.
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
    const sorted = [...trLinks].sort((a, b) => {
      const score = (t: string) =>
        t.includes('vtt') ? 3 : t.includes('srt') ? 2 : t.includes('json') ? 1 : 0;
      return score(b.type) - score(a.type);
    });
    for (const link of sorted) {
      try {
        const resp = await fetchWithTimeout(link.url, 12000);
        if (!resp.ok) continue;
        const body = await resp.text();
        const cues = parseTranscriptDocument(body, link.type);
        if (cues.length > 0) {
          rawCues = mergeFragmentedCues(cues, language).slice(0, 4000);
          sourceKind = 'rss_transcript';
          break;
        }
      } catch {
        // Try next transcript link
      }
    }
  }

  // Tier 2: Whisper AI Full-Episode Audio Transcription (12MB sequential Range chunks)
  if (rawCues.length === 0 && settings.asrApiKey.trim() && extra?.audioUrl) {
    const cues = await transcribeAudioViaWhisper(
      extra.audioUrl,
      language,
      settings,
      onStatus
    );
    if (cues.length > 0) {
      rawCues = mergeFragmentedCues(cues, language).slice(0, 4000);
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
    },
    settings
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
