jest.mock('@/store/useAppStore', () => ({
  useAppStore: jest.fn(),
}));

jest.mock('@/db/podcastRepo', () => ({
  PodcastRepo: {
    getTranscript: jest.fn(),
    saveTranscript: jest.fn(),
  },
}));

import {
  I18N_DICTIONARIES,
  I18nKey,
  getCategoryDisplayLabel,
  getThemeDisplayName,
  getThemeDisplaySubtitle,
  tFor,
} from '../src/i18n';
import {
  getPodcastTranscriptCacheKey,
  translateLinesToTarget,
} from '../src/services/podcast/podcastTranslator';
import { DEFAULT_SETTINGS } from '../src/db/settingsStorage';
import { AppLanguage, ThemeId } from '../src/types';

describe('i18n trilingual dictionary & podcast language follow', () => {
  it('maintains 100% key parity and non-empty strings across zh, ja, en', () => {
    const zhKeys = Object.keys(I18N_DICTIONARIES.zh).sort();
    const jaKeys = Object.keys(I18N_DICTIONARIES.ja).sort();
    const enKeys = Object.keys(I18N_DICTIONARIES.en).sort();

    expect(jaKeys).toEqual(zhKeys);
    expect(enKeys).toEqual(zhKeys);

    const langs: AppLanguage[] = ['zh', 'ja', 'en'];
    for (const lang of langs) {
      for (const k of zhKeys as I18nKey[]) {
        expect(I18N_DICTIONARIES[lang][k].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('interpolates parameters cleanly in all 3 languages', () => {
    expect(tFor('zh', 'pod.spreadCounter', { cur: 2, total: 10 })).toBe(
      '双语精读 · 第 2 / 10 跨页'
    );
    expect(tFor('ja', 'pod.spreadCounter', { cur: 2, total: 10 })).toBe(
      '二言語精聴 · 2 / 10 見開き'
    );
    expect(tFor('en', 'pod.spreadCounter', { cur: 2, total: 10 })).toBe(
      'Bilingual Reader · Spread 2 / 10'
    );
  });

  it('resolves all 6 theme display names and subtitles across zh / ja / en', () => {
    const themes: ThemeId[] = [
      'eva01',
      'lavender',
      'ivoryGold',
      'obsidianGold',
      'endfieldLight',
      'endfieldDark',
    ];
    for (const lang of ['zh', 'ja', 'en'] as AppLanguage[]) {
      for (const id of themes) {
        expect(getThemeDisplayName(lang, id).length).toBeGreaterThan(0);
        expect(getThemeDisplaySubtitle(lang, id).length).toBeGreaterThan(0);
      }
    }
    expect(getCategoryDisplayLabel('ja', 'podcast')).toBe('ポッドキャスト');
    expect(getCategoryDisplayLabel('en', 'recommend')).toBe('For You');
  });

  it('namespaces podcast transcript cache keys by target language', () => {
    expect(getPodcastTranscriptCacheKey('ep_123', 'zh')).toBe('ep_123');
    expect(getPodcastTranscriptCacheKey('ep_123', 'ja')).toBe('ep_123::ja');
    expect(getPodcastTranscriptCacheKey('ep_123', 'en')).toBe('ep_123::en');
  });

  it('passes through when sourceLang equals targetLang without network call', async () => {
    const resJa = await translateLinesToTarget(['  こんにちは  '], 'ja', 'ja');
    expect(resJa).toEqual(['こんにちは']);
    const resEn = await translateLinesToTarget(['Hello   world'], 'en', 'en');
    expect(resEn).toEqual(['Hello world']);
  });

  it('translates en -> ja via configured LLM endpoint with strict id mapping', async () => {
    const prevFetch = global.fetch;
    const mockFetch = jest.fn(async (_url: unknown, init?: { body?: string }) => {
      const payload = JSON.parse(String(init?.body || '{}')) as {
        messages: Array<{ content: string }>;
      };
      // Verify Japanese system prompt is used
      expect(payload.messages[0].content).toContain('日本語');
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  translations: [
                    { id: 1, text: '二番目の文' },
                    { id: 0, text: '一番目の文' },
                  ],
                }),
              },
            },
          ],
        }),
      };
    });
    (global as unknown as { fetch: unknown }).fetch = mockFetch;

    try {
      const out = await translateLinesToTarget(
        ['First sentence', 'Second sentence'],
        'en',
        'ja',
        undefined,
        {
          ...DEFAULT_SETTINGS,
          appLanguage: 'ja',
          asrApiKey: 'gsk_test_key',
          asrBaseUrl: 'https://api.groq.com/openai/v1',
        }
      );
      expect(out).toEqual(['一番目の文', '二番目の文']);
    } finally {
      (global as unknown as { fetch: unknown }).fetch = prevFetch;
    }
  });
});
