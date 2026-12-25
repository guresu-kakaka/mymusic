import {
  AppLanguage,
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
  if (cues.length === 0) return [];
  // Ensure strictly monotonic start timestamps so binary/linear cue lookup never stalls
  const sorted = [...cues].sort((a, b) => a.timeMs - b.timeMs);
  if (sorted.length === 1) return sorted;
  const maxChars = language === 'ja' ? 75 : 150;
  const sentenceEndRe = /[.!?。！？…]$/;

  const merged: RawTranscriptCue[] = [];
  let cur: RawTranscriptCue = {
    timeMs: sorted[0].timeMs,
    endMs: sorted[0].endMs,
    text: sorted[0].text.replace(/\s+/g, ' ').trim(),
  };

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];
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
        timeMs: Math.max(cur.timeMs, next.timeMs),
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

export function getPodcastTranscriptCacheKey(
  episodeId: string,
  targetLang: AppLanguage = 'zh'
): string {
  return targetLang === 'zh' ? episodeId : `${episodeId}::${targetLang}`;
}

interface TargetLangConfig {
  gtx: string;
  myMemory: string;
  llmPrompt: string;
}

function getTargetLangConfig(targetLang: AppLanguage): TargetLangConfig {
  if (targetLang === 'ja') {
    return {
      gtx: 'ja',
      myMemory: 'ja',
      llmPrompt:
        'あなたはプロのポッドキャスト二言語字幕翻訳者です。入力された id 付きの各文を自然で読みやすい日本語に1対1で翻訳してください。結合や分割は禁止です。必ず JSON オブジェクト {"translations": [{"id": 0, "text": "..."}, ...]} を返してください。',
    };
  }
  if (targetLang === 'en') {
    return {
      gtx: 'en',
      myMemory: 'en',
      llmPrompt:
        'You are a professional bilingual podcast subtitle translator. Translate each id-indexed input line 1-to-1 into natural, idiomatic English without merging or splitting lines. Strictly return a JSON object {"translations": [{"id": 0, "text": "..."}, ...]} matching every input id.',
    };
  }
  return {
    gtx: 'zh-CN',
    myMemory: 'zh-CN',
    llmPrompt:
      '你是专业播客双语字幕译者。请把输入的每条带 id 的文本逐条翻译为自然流畅的简体中文，严禁合并或拆行。严格返回 JSON 对象 {"translations": [{"id": 0, "text": "..."}, ...]}，每条 id 必须与输入完全一一对应。',
  };
}

/**
 * Translate an array of podcast sentences into the target display language
 * (zh / ja / en) using contextual LLM batching when an API key is configured,
 * or safe-length Google GTX + MyMemory fallback, guaranteeing strict 1-to-1 line alignment.
 */
export async function translateLinesToTarget(
  lines: string[],
  sourceLang: PodcastLanguage,
  targetLang: AppLanguage = 'zh',
  onProgress?: (done: number, total: number) => void,
  settings?: AppSettings
): Promise<string[]> {
  if (lines.length === 0) return [];
  if (sourceLang === targetLang) {
    onProgress?.(lines.length, lines.length);
    return lines.map((l) => l.replace(/\s+/g, ' ').trim());
  }

  const sl =
    sourceLang === 'ja'
      ? 'ja'
      : sourceLang === 'zh'
        ? 'zh-CN'
        : sourceLang === 'en'
          ? 'en'
          : 'auto';
  const targetCfg = getTargetLangConfig(targetLang);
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
                    content: targetCfg.llmPrompt,
                  },
                  {
                    role: 'user',
                    content: JSON.stringify({
                      items: slice.map((text, id) => ({ id, text })),
                    }),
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
          const parsed = JSON.parse(rawContent) as {
            translations?: Array<string | { id?: number; zh?: string; text?: string }>;
          };
          const byId = new Map<number, string>();
          if (Array.isArray(parsed.translations)) {
            parsed.translations.forEach((entry, arrIdx) => {
              if (typeof entry === 'string') {
                const clean = entry.trim();
                if (clean) byId.set(arrIdx, clean);
              } else if (entry && typeof entry === 'object') {
                const id = typeof entry.id === 'number' ? entry.id : arrIdx;
                const clean = String(entry.text ?? entry.zh ?? '').trim();
                if (clean) byId.set(id, clean);
              }
            });
          }

          // Fill any missing IDs individually so mid-batch shifts never happen
          for (let k = 0; k < slice.length; k++) {
            const hit = byId.get(k);
            results[start + k] =
              hit ||
              (await translateSingleLinePublic(slice[k], sl, targetCfg)) ||
              slice[k];
          }
          llmCompleted += slice.length;
          onProgress?.(llmCompleted, lines.length);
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
  return translateLinesViaPublicEndpoints(lines, sl, targetCfg, onProgress);
}

/**
 * Backward-compatible wrapper targeting Simplified Chinese.
 */
export async function translateLinesToChinese(
  lines: string[],
  sourceLang: PodcastLanguage,
  onProgress?: (done: number, total: number) => void,
  settings?: AppSettings
): Promise<string[]> {
  return translateLinesToTarget(lines, sourceLang, 'zh', onProgress, settings);
}

async function translateSingleLinePublic(
  text: string,
  sl: string,
  targetCfg: TargetLangConfig
): Promise<string> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  try {
    const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${encodeURIComponent(
      targetCfg.gtx
    )}&dt=t&q=${encodeURIComponent(clean)}`;
    const gr = await fetchWithTimeout(gUrl, 9000);
    if (gr.ok) {
      const gd = (await gr.json()) as unknown[];
      if (Array.isArray(gd) && Array.isArray(gd[0])) {
        const translated = (gd[0] as unknown[])
          .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
          .join('')
          .trim();
        if (translated) return translated;
      }
    }
  } catch {
    // Fall through to MyMemory
  }

  try {
    const srcPair = sl === 'ja' ? 'ja' : sl === 'zh-CN' ? 'zh-CN' : 'en';
    const pair = `${srcPair}|${targetCfg.myMemory}`;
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
  targetCfg: TargetLangConfig,
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const results: string[] = new Array(lines.length).fill('');
  // Keep raw chunk <= 400 chars so CJK UTF-8 URL-encoded length stays safely under ~3600 bytes
  const chunks: Array<{ indices: number[]; texts: string[] }> = [];
  let curIndices: number[] = [];
  let curTexts: string[] = [];
  let curLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].replace(/\s+/g, ' ').trim();
    if ((curLen + t.length > 400 || curTexts.length >= 5) && curTexts.length > 0) {
      chunks.push({ indices: curIndices, texts: curTexts });
      curIndices = [];
      curTexts = [];
      curLen = 0;
    }
    curIndices.push(i);
    curTexts.push(t);
    curLen += t.length + 10;
  }
  if (curTexts.length > 0) {
    chunks.push({ indices: curIndices, texts: curTexts });
  }

  let completed = 0;
  for (const chunk of chunks) {
    // Prefix each line with an explicit numeric index tag [#k#] so misalignment is detectable
    const joined = chunk.texts.map((t, k) => `[#${k}#] ${t}`).join('\n');
    const byLocalIdx = new Map<number, string>();

    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${encodeURIComponent(
        targetCfg.gtx
      )}&dt=t&q=${encodeURIComponent(joined)}`;
      const res = await fetchWithTimeout(url, 10000);
      if (res.ok) {
        const data = (await res.json()) as unknown[];
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const fullTranslated = (data[0] as unknown[])
            .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : ''))
            .join('');
          const tagRe = /\[#\s*(\d+)\s*#\]\s*([\s\S]*?)(?=(?:\[#\s*\d+\s*#\])|$)/g;
          let m: RegExpExecArray | null;
          while ((m = tagRe.exec(fullTranslated)) !== null) {
            const idx = parseInt(m[1], 10);
            const val = (m[2] || '').trim();
            if (idx >= 0 && idx < chunk.texts.length && val) {
              byLocalIdx.set(idx, val);
            }
          }
        }
      }
    } catch {
      // Fall back to line-by-line
    }

    for (let k = 0; k < chunk.indices.length; k++) {
      const hit = byLocalIdx.get(k);
      results[chunk.indices[k]] =
        hit ||
        (await translateSingleLinePublic(chunk.texts[k], sl, targetCfg)) ||
        chunk.texts[k];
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
  trackDurationMs = 0,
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
  // 23 MB per chunk (under 25 MB Whisper limit): fits ~25-35 min podcasts in ONE un-split file (zero drift!)
  const CHUNK_BYTES = 23 * 1024 * 1024;
  const MAX_CHUNKS = 6; // Up to ~138 MB (~2+ hours)

  // Resolve final CDN URL (avoids Dynamic Ad Insertion changing mid-episode across Range calls) & totalBytes
  let resolvedAudioUrl = audioUrl;
  let totalBytes: number | null = null;
  let etag: string | null = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const headRes = await fetch(audioUrl, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
      });
      if (headRes.url) resolvedAudioUrl = headRes.url;
      const cl = Number(headRes.headers.get('content-length') || '0');
      if (Number.isFinite(cl) && cl > 0) totalBytes = cl;
      etag = headRes.headers.get('etag');
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Proceed with original audioUrl
  }

  const allCues: RawTranscriptCue[] = [];
  let cumulativeOffsetMs = 0;
  let chunkCountUsed = 0;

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
        ? '正在下载音频进行高精度 AI 识别...'
        : `正在识别第 ${chunkIdx + 1} 段音频（已对齐 ${Math.round(cumulativeOffsetMs / 60000)} 分钟）...`
    );

    try {
      const dlHeaders: Record<string, string> = {
        Range: `bytes=${startByte}-${endByte}`,
        'User-Agent': 'LuminaMusic/1.1',
      };
      if (chunkIdx > 0 && etag) {
        dlHeaders['If-Range'] = etag;
      }

      let dl = await FileSystem.downloadAsync(resolvedAudioUrl, tmpPath, {
        headers: dlHeaders,
      });
      if (dl.status < 200 || dl.status >= 300) {
        if (chunkIdx === 0) {
          dl = await FileSystem.downloadAsync(resolvedAudioUrl, tmpPath, {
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

      chunkCountUsed += 1;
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

  // Calibrate multi-chunk VBR drift against known episode duration when available
  if (
    chunkCountUsed > 1 &&
    trackDurationMs > 60000 &&
    cumulativeOffsetMs > 60000
  ) {
    const ratio = trackDurationMs / cumulativeOffsetMs;
    if (ratio > 0.88 && ratio < 1.12 && Math.abs(trackDurationMs - cumulativeOffsetMs) > 2500) {
      for (const cue of allCues) {
        cue.timeMs = Math.round(cue.timeMs * ratio);
        if (cue.endMs !== undefined) {
          cue.endMs = Math.round(cue.endMs * ratio);
        }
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
  const targetLang: AppLanguage = settings.appLanguage || 'zh';
  const cacheKey = getPodcastTranscriptCacheKey(track.id, targetLang);

  if (!forceRefresh) {
    const cached = await PodcastRepo.getTranscript(cacheKey);
    if (cached && cached.lines.length > 0) {
      return cached;
    }
  }

  let rawCues: RawTranscriptCue[] = [];
  let sourceKind: PodcastTranscriptRecord['sourceKind'] = 'summary_fallback';

  // Tier 1: Native RSS <podcast:transcript> (SRT / VTT / JSON)
  const trLinks = extra?.transcripts ?? [];
  if (trLinks.length > 0) {
    onStatus?.(
      targetLang === 'ja'
        ? 'ポッドキャストの公式字幕を検出、取得中...'
        : targetLang === 'en'
          ? 'Detected native RSS transcript, fetching...'
          : '检测到播客原生字幕轨，正在下载解析...'
    );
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

  // Tier 2: Whisper AI Full-Episode Audio Transcription (23MB chunks + VBR calibration)
  if (rawCues.length === 0 && settings.asrApiKey.trim() && extra?.audioUrl) {
    const cues = await transcribeAudioViaWhisper(
      extra.audioUrl,
      language,
      settings,
      track.durationMs || 0,
      onStatus
    );
    if (cues.length > 0) {
      rawCues = mergeFragmentedCues(cues, language).slice(0, 4000);
      sourceKind = 'whisper_asr';
    }
  }

  // Tier 3: Zero-key fallback — translate episode title & detailed show notes into bilingual segments
  if (rawCues.length === 0) {
    onStatus?.(
      targetLang === 'ja'
        ? 'タイトルと番組概要を翻訳中...'
        : targetLang === 'en'
          ? 'Translating episode title & show notes...'
          : '正在免费翻译本期节目标题与内容摘要...'
    );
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

  // Translate all original lines to the active app display language (zh / ja / en)
  onStatus?.(
    targetLang === 'ja'
      ? `${rawCues.length} 文を日本語の二言語字幕に翻訳中...`
      : targetLang === 'en'
        ? `Translating ${rawCues.length} lines into bilingual English subtitles...`
        : `正在将 ${rawCues.length} 句${language === 'ja' ? '日语' : language === 'zh' ? '中文' : '英语'}翻译为双语对照...`
  );
  const translatedList = await translateLinesToTarget(
    rawCues.map((c) => c.text),
    language,
    targetLang,
    (done, total) => {
      onStatus?.(
        targetLang === 'ja'
          ? `二言語翻訳中 ${done} / ${total}...`
          : targetLang === 'en'
            ? `Translating ${done} / ${total}...`
            : `双语翻译中 ${done} / ${total}...`
      );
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
    episodeId: cacheKey,
    language,
    sourceKind,
    lines: bilingualLines,
    updatedAt: Date.now(),
  };

  await PodcastRepo.saveTranscript(record);
  return record;
}
