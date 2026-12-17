import {
  parseItunesDurationMs,
  parsePodcastRssXml,
  parseTranscriptDocument,
} from '@/services/podcast/rssParser';
import { pureSha1Hex } from '@/services/podcast/podcastApis';
import {
  DEFAULT_PODCAST_FEEDS,
  EXTRA_PODCAST_LIBRARY,
  PODCAST_LIBRARY_CATALOG,
} from '@/services/podcast/podcastCatalog';
import {
  mergeFragmentedCues,
  translateLinesToChinese,
} from '@/services/podcast/podcastTranslator';

describe('Podcast RSS, Transcript & API helpers', () => {
  test('pureSha1Hex matches RFC 3174 standard test vectors', () => {
    expect(pureSha1Hex('abc')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(pureSha1Hex('')).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
  });

  test('parseItunesDurationMs parses seconds, MM:SS and HH:MM:SS', () => {
    expect(parseItunesDurationMs('360')).toBe(360000);
    expect(parseItunesDurationMs('06:15')).toBe(375000);
    expect(parseItunesDurationMs('1:02:03')).toBe(3723000);
  });

  test('parsePodcastRssXml extracts episodes, enclosures and podcast:transcript', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">
        <channel>
          <title>Global News Podcast</title>
          <language>en-GB</language>
          <itunes:author>BBC World Service</itunes:author>
          <itunes:image href="https://example.com/bbc.jpg" />
          <item>
            <title><![CDATA[World Headlines Today]]></title>
            <description><![CDATA[<p>Top stories from around the world.</p>]]></description>
            <guid>ep-001</guid>
            <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
            <itunes:duration>28:10</itunes:duration>
            <enclosure url="https://example.com/audio.mp3" type="audio/mpeg" length="123456" />
            <podcast:transcript url="https://example.com/ep1.vtt" type="text/vtt" language="en" />
          </item>
        </channel>
      </rss>`;

    const parsed = parsePodcastRssXml(sampleXml);
    expect(parsed.title).toBe('Global News Podcast');
    expect(parsed.language).toBe('en');
    expect(parsed.episodes).toHaveLength(1);
    expect(parsed.episodes[0].audioUrl).toBe('https://example.com/audio.mp3');
    expect(parsed.episodes[0].durationMs).toBe(1690000);
    expect(parsed.episodes[0].transcripts).toHaveLength(1);
    expect(parsed.episodes[0].transcripts[0].url).toBe('https://example.com/ep1.vtt');
  });

  test('parseTranscriptDocument parses WebVTT, SRT and JSON cues', () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.500
Hello and welcome to Global News.

00:00:05.000 --> 00:00:09.000
Today we examine global markets.`;
    const cues = parseTranscriptDocument(vtt, 'text/vtt');
    expect(cues).toHaveLength(2);
    expect(cues[0].timeMs).toBe(1000);
    expect(cues[0].text).toBe('Hello and welcome to Global News.');
    expect(cues[1].timeMs).toBe(5000);

    const jsonCues = parseTranscriptDocument(
      JSON.stringify({
        segments: [{ startTime: 2.5, endTime: 5.0, body: 'こんにちは世界' }],
      }),
      'application/json'
    );
    expect(jsonCues).toHaveLength(1);
    expect(jsonCues[0].timeMs).toBe(2500);
    expect(jsonCues[0].text).toBe('こんにちは世界');
  });

  test('default podcast catalog includes EN and JA flagship feeds', () => {
    const enCount = DEFAULT_PODCAST_FEEDS.filter((f) => f.language === 'en').length;
    const jaCount = DEFAULT_PODCAST_FEEDS.filter((f) => f.language === 'ja').length;
    expect(DEFAULT_PODCAST_FEEDS).toHaveLength(10);
    expect(enCount).toBeGreaterThanOrEqual(4);
    expect(jaCount).toBeGreaterThanOrEqual(4);
    expect(DEFAULT_PODCAST_FEEDS.some((f) => f.title.includes('Global News'))).toBe(true);
    expect(DEFAULT_PODCAST_FEEDS.some((f) => f.title.includes('Life Kit'))).toBe(true);
  });

  test('curated podcast library includes ZH tech & entertainment plus EN/JA feeds without duplicate URLs', async () => {
    expect(EXTRA_PODCAST_LIBRARY.length).toBeGreaterThanOrEqual(15);
    expect(PODCAST_LIBRARY_CATALOG.length).toBe(
      DEFAULT_PODCAST_FEEDS.length + EXTRA_PODCAST_LIBRARY.length
    );
    const zhTech = PODCAST_LIBRARY_CATALOG.filter((f) => f.libraryGroup === 'zh_tech');
    const zhEnt = PODCAST_LIBRARY_CATALOG.filter((f) => f.libraryGroup === 'zh_ent');
    expect(zhTech.length).toBeGreaterThanOrEqual(3);
    expect(zhEnt.length).toBeGreaterThanOrEqual(4);

    const urls = PODCAST_LIBRARY_CATALOG.map((f) => f.feedUrl);
    expect(new Set(urls).size).toBe(urls.length);

    const passthrough = await translateLinesToChinese(['你好，播客世界'], 'zh');
    expect(passthrough).toEqual(['你好，播客世界']);
  });

  test('mergeFragmentedCues merges sub-clauses across 17+ min without losing timestamps', () => {
    const cues = [
      { timeMs: 1020000, endMs: 1022500, text: 'When we look at' },
      { timeMs: 1022800, endMs: 1025000, text: 'the global economy today.' },
      { timeMs: 1026000, endMs: 1029000, text: 'Inflation is cooling.' },
    ];
    const merged = mergeFragmentedCues(cues, 'en');
    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({
      timeMs: 1020000,
      endMs: 1025000,
      text: 'When we look at the global economy today.',
    });
    expect(merged[1].timeMs).toBe(1026000);
  });

  test('mergeFragmentedCues sorts out-of-order timestamps monotonically and LLM path aligns by ID', async () => {
    const unsorted = [
      { timeMs: 8000, endMs: 11000, text: 'Second sentence.' },
      { timeMs: 2000, endMs: 5000, text: 'First sentence.' },
    ];
    const merged = mergeFragmentedCues(unsorted, 'en');
    expect(merged.map((c) => c.timeMs)).toEqual([2000, 8000]);

    const origFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                translations: [
                  { id: 1, zh: '第二句中文' },
                  { id: 0, zh: '第一句中文' },
                ],
              }),
            },
          },
        ],
      }),
    } as unknown as Response);

    try {
      const translated = await translateLinesToChinese(
        ['First line.', 'Second line.'],
        'en',
        undefined,
        {
          asrApiKey: 'test-key',
          asrBaseUrl: 'https://api.groq.com/openai/v1',
        } as any
      );
      expect(translated).toEqual(['第一句中文', '第二句中文']);
    } finally {
      global.fetch = origFetch;
    }
  });
});
