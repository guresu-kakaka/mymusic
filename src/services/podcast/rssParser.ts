import {
  PodcastEpisode,
  PodcastFeed,
  PodcastLanguage,
  PodcastTranscriptLink,
} from '@/types';

export interface ParsedRssChannel {
  title: string;
  author: string;
  description: string;
  artworkUrl: string;
  language: PodcastLanguage;
  episodes: PodcastEpisode[];
}

export interface RawTranscriptCue {
  timeMs: number;
  endMs?: number;
  text: string;
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlTags(input: string): string {
  return decodeXmlEntities(input)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function extractTagContent(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(':', '\\:');
    const re = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
      'i'
    );
    const m = block.match(re);
    if (m && m[1]) {
      return decodeXmlEntities(m[1]).trim();
    }
  }
  return '';
}

function extractAttr(tagStr: string, attrName: string): string {
  const re = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tagStr.match(re);
  return decodeXmlEntities((m?.[1] ?? m?.[2] ?? '').trim());
}

export function parseItunesDurationMs(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  if (/^\d+$/.test(clean)) {
    return parseInt(clean, 10) * 1000;
  }
  const parts = clean.split(':').map((p) => parseFloat(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return 0;
}

export function detectLanguageFromCode(
  code?: string,
  sampleText?: string
): PodcastLanguage {
  const lc = (code || '').toLowerCase();
  if (lc.startsWith('ja') || lc.includes('jp')) return 'ja';
  if (lc.startsWith('en')) return 'en';
  if (lc.startsWith('zh')) return 'zh';
  if (sampleText) {
    if (/[\u3040-\u30ff]/.test(sampleText)) return 'ja';
    if (/[\u4e00-\u9fff]/.test(sampleText)) return 'zh';
  }
  return 'en';
}

function stableId(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `ep_${(h >>> 0).toString(36)}`;
}

/**
 * Pure JS RSS 2.0 Podcast XML parser with Podcasting 2.0 <podcast:transcript> support.
 */
export function parsePodcastRssXml(
  xml: string,
  feedMeta?: Partial<PodcastFeed>,
  maxEpisodes = 20
): ParsedRssChannel {
  const firstItemIdx = xml.search(/<item[\s>]/i);
  const channelHead = firstItemIdx >= 0 ? xml.slice(0, firstItemIdx) : xml;

  const channelTitle =
    feedMeta?.title ||
    stripHtmlTags(extractTagContent(channelHead, ['title'])) ||
    '未命名播客';
  const channelAuthor =
    feedMeta?.author ||
    stripHtmlTags(
      extractTagContent(channelHead, ['itunes:author', 'author', 'dc:creator'])
    ) ||
    channelTitle;
  const channelDesc =
    stripHtmlTags(
      extractTagContent(channelHead, ['itunes:summary', 'description'])
    ) ||
    feedMeta?.description ||
    '';

  let channelArt = feedMeta?.artworkUrl || '';
  if (!channelArt) {
    const itunesImg = channelHead.match(/<itunes:image[^>]*>/i);
    if (itunesImg) channelArt = extractAttr(itunesImg[0], 'href');
  }
  if (!channelArt) {
    const imgBlock = channelHead.match(/<image>[\s\S]*?<\/image>/i);
    if (imgBlock) channelArt = extractTagContent(imgBlock[0], ['url']);
  }

  const rawLang = extractTagContent(channelHead, ['language']);
  const language =
    feedMeta?.language ||
    detectLanguageFromCode(rawLang, `${channelTitle} ${channelDesc}`);

  const episodes: PodcastEpisode[] = [];
  const itemRegex = /<item[\s>][\s\S]*?<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && episodes.length < maxEpisodes) {
    const itemXml = match[0];

    // Extract audio enclosure URL
    const encMatches = itemXml.match(/<enclosure[^>]*>/gi) || [];
    let audioUrl = '';
    for (const encTag of encMatches) {
      const url = extractAttr(encTag, 'url');
      const type = extractAttr(encTag, 'type').toLowerCase();
      if (
        url &&
        (type.startsWith('audio/') ||
          /\.(mp3|m4a|aac|ogg|wav|opus)(\?|$)/i.test(url) ||
          !audioUrl)
      ) {
        audioUrl = url;
        if (type.startsWith('audio/')) break;
      }
    }
    if (!audioUrl) continue;

    const epTitle =
      stripHtmlTags(extractTagContent(itemXml, ['title'])) || 'Untitled Episode';
    const epDesc = stripHtmlTags(
      extractTagContent(itemXml, [
        'content:encoded',
        'itunes:summary',
        'description',
      ])
    );
    const guid = extractTagContent(itemXml, ['guid']) || audioUrl;
    const pubDateStr = extractTagContent(itemXml, ['pubDate', 'dc:date']);
    const pubDateMs = pubDateStr ? Date.parse(pubDateStr) || Date.now() : Date.now();
    const durationMs = parseItunesDurationMs(
      extractTagContent(itemXml, ['itunes:duration'])
    );

    let epCover = channelArt;
    const epImg = itemXml.match(/<itunes:image[^>]*>/i);
    if (epImg) {
      const href = extractAttr(epImg[0], 'href');
      if (href) epCover = href;
    }

    // Podcasting 2.0 <podcast:transcript url="..." type="..."/>
    const transcripts: PodcastTranscriptLink[] = [];
    const trMatches = itemXml.match(/<podcast:transcript[^>]*>/gi) || [];
    for (const trTag of trMatches) {
      const url = extractAttr(trTag, 'url');
      const type = extractAttr(trTag, 'type') || 'text/vtt';
      const trLang = extractAttr(trTag, 'language');
      if (url) {
        transcripts.push({ url, type, language: trLang || undefined });
      }
    }

    const feedId = feedMeta?.id || stableId(feedMeta?.feedUrl || channelTitle);

    episodes.push({
      id: `${feedId}_${stableId(guid)}`,
      feedId,
      feedTitle: channelTitle,
      feedAuthor: channelAuthor,
      language,
      title: epTitle,
      description: epDesc,
      audioUrl,
      coverUrl: epCover,
      durationMs,
      pubDateMs,
      transcripts,
    });
  }

  return {
    title: channelTitle,
    author: channelAuthor,
    description: channelDesc,
    artworkUrl: channelArt,
    language,
    episodes,
  };
}

function parseTimestampToMs(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = parseFloat(parts[0]) || 0;
    const m = parseFloat(parts[1]) || 0;
    const s = parseFloat(parts[2]) || 0;
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  }
  if (parts.length === 2) {
    const m = parseFloat(parts[0]) || 0;
    const s = parseFloat(parts[1]) || 0;
    return Math.round((m * 60 + s) * 1000);
  }
  return 0;
}

/**
 * Parses SRT, WebVTT, or Podcasting 2.0 JSON transcript files into timed cues.
 */
export function parseTranscriptDocument(
  rawText: string,
  mimeType = ''
): RawTranscriptCue[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // 1. Podcasting 2.0 JSON transcript
  if (mimeType.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        segments?: Array<{ startTime?: number; endTime?: number; body?: string; text?: string }>;
      };
      const segs = Array.isArray(parsed) ? parsed : parsed.segments;
      if (Array.isArray(segs)) {
        return segs
          .map((s: any) => ({
            timeMs: Math.round(Number(s.startTime ?? s.start ?? 0) * 1000),
            endMs:
              s.endTime !== undefined || s.end !== undefined
                ? Math.round(Number(s.endTime ?? s.end) * 1000)
                : undefined,
            text: stripHtmlTags(String(s.body ?? s.text ?? '')).trim(),
          }))
          .filter((c) => c.text.length > 0);
      }
    } catch {
      // Fall through to VTT/SRT parser
    }
  }

  // 2. WebVTT / SRT cue parser
  const normalized = trimmed.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: RawTranscriptCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const timeParts = lines[timeLineIdx].split('-->');
    if (timeParts.length < 2) continue;

    const startMs = parseTimestampToMs(timeParts[0].split(/\s+/)[0]);
    const endMs = parseTimestampToMs(timeParts[1].trim().split(/\s+/)[0]);
    const text = stripHtmlTags(lines.slice(timeLineIdx + 1).join(' ')).trim();
    if (text) {
      cues.push({ timeMs: startMs, endMs: endMs > startMs ? endMs : undefined, text });
    }
  }

  if (cues.length > 0) return cues;

  // 3. Plain text fallback (split into readable sentences)
  const plainLines = stripHtmlTags(trimmed)
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2)
    .slice(0, 120);

  return plainLines.map((text, idx) => ({
    timeMs: idx * 8000,
    text,
  }));
}
