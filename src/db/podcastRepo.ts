import { getDatabase } from './schema';
import {
  BilingualSubtitleLine,
  PodcastFeed,
  PodcastLanguage,
  PodcastTranscriptRecord,
} from '@/types';
import { hasFlag, setFlag } from './settingsStorage';
import { DEFAULT_PODCAST_FEEDS } from '@/services/podcast/podcastCatalog';

interface PodcastFeedRow {
  id: string;
  title: string;
  author: string;
  description: string;
  feed_url: string;
  artwork_url: string;
  language: string;
  category: string;
  sort_order: number;
  is_builtin: number;
  source: string;
  created_at: number;
}

interface TranscriptRow {
  episode_id: string;
  language: string;
  source_kind: string;
  lines_json: string;
  updated_at: number;
}

function mapFeedRow(row: PodcastFeedRow): PodcastFeed {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    description: row.description,
    feedUrl: row.feed_url,
    artworkUrl: row.artwork_url,
    language: (row.language as PodcastLanguage) || 'en',
    category: row.category || '精选',
    sortOrder: row.sort_order,
    isBuiltin: row.is_builtin === 1,
    source: (row.source as PodcastFeed['source']) || 'builtin',
    createdAt: row.created_at,
  };
}

export const PodcastRepo = {
  async ensureSeeded(): Promise<void> {
    if (hasFlag('podcast_defaults_seeded_v1')) return;
    const db = await getDatabase();
    const now = Date.now();
    for (let i = 0; i < DEFAULT_PODCAST_FEEDS.length; i++) {
      const f = DEFAULT_PODCAST_FEEDS[i];
      await db.runAsync(
        `INSERT OR IGNORE INTO podcast_feeds
          (id, title, author, description, feed_url, artwork_url, language, category, sort_order, is_builtin, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'builtin', ?)`,
        [
          f.id,
          f.title,
          f.author,
          f.description,
          f.feedUrl,
          f.artworkUrl,
          f.language,
          f.category,
          i,
          now,
        ]
      );
    }
    setFlag('podcast_defaults_seeded_v1');
  },

  async listFeeds(): Promise<PodcastFeed[]> {
    await this.ensureSeeded();
    const db = await getDatabase();
    const rows = await db.getAllAsync<PodcastFeedRow>(
      `SELECT * FROM podcast_feeds ORDER BY sort_order ASC, created_at ASC`
    );
    return rows.map(mapFeedRow);
  },

  async addOrUpdateFeed(input: {
    id?: string;
    title: string;
    author?: string;
    description?: string;
    feedUrl: string;
    artworkUrl?: string;
    language?: PodcastLanguage;
    category?: string;
    source?: PodcastFeed['source'];
  }): Promise<PodcastFeed> {
    await this.ensureSeeded();
    const db = await getDatabase();
    const existing = await db.getFirstAsync<PodcastFeedRow>(
      `SELECT * FROM podcast_feeds WHERE feed_url = ?`,
      [input.feedUrl.trim()]
    );
    if (existing) {
      return mapFeedRow(existing);
    }

    const maxRow = await db.getFirstAsync<{ maxOrder: number | null }>(
      `SELECT MAX(sort_order) as maxOrder FROM podcast_feeds`
    );
    const nextOrder = (maxRow?.maxOrder ?? -1) + 1;
    const now = Date.now();
    const id =
      input.id ||
      `pod_${now}_${Math.random().toString(36).slice(2, 7)}`;

    await db.runAsync(
      `INSERT INTO podcast_feeds
        (id, title, author, description, feed_url, artwork_url, language, category, sort_order, is_builtin, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        input.title.trim() || '自定义播客',
        (input.author || '').trim(),
        (input.description || '').trim(),
        input.feedUrl.trim(),
        (input.artworkUrl || '').trim(),
        input.language || 'en',
        (input.category || '订阅').trim(),
        nextOrder,
        input.source || 'custom',
        now,
      ]
    );

    return {
      id,
      title: input.title.trim() || '自定义播客',
      author: (input.author || '').trim(),
      description: (input.description || '').trim(),
      feedUrl: input.feedUrl.trim(),
      artworkUrl: (input.artworkUrl || '').trim(),
      language: input.language || 'en',
      category: (input.category || '订阅').trim(),
      sortOrder: nextOrder,
      isBuiltin: false,
      source: input.source || 'custom',
      createdAt: now,
    };
  },

  async removeFeed(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM podcast_feeds WHERE id = ?`, [id]);
  },

  async saveCustomOrder(orderedIds: string[]): Promise<void> {
    const db = await getDatabase();
    for (let i = 0; i < orderedIds.length; i++) {
      await db.runAsync(
        `UPDATE podcast_feeds SET sort_order = ? WHERE id = ?`,
        [i, orderedIds[i]]
      );
    }
  },

  async resetDefaults(): Promise<void> {
    const db = await getDatabase();
    const now = Date.now();
    for (let i = 0; i < DEFAULT_PODCAST_FEEDS.length; i++) {
      const f = DEFAULT_PODCAST_FEEDS[i];
      await db.runAsync(
        `INSERT OR REPLACE INTO podcast_feeds
          (id, title, author, description, feed_url, artwork_url, language, category, sort_order, is_builtin, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'builtin', ?)`,
        [
          f.id,
          f.title,
          f.author,
          f.description,
          f.feedUrl,
          f.artworkUrl,
          f.language,
          f.category,
          i,
          now,
        ]
      );
    }
  },

  async getTranscript(episodeId: string): Promise<PodcastTranscriptRecord | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<TranscriptRow>(
      `SELECT * FROM podcast_transcripts WHERE episode_id = ?`,
      [episodeId]
    );
    if (!row) return null;
    try {
      const lines = JSON.parse(row.lines_json) as BilingualSubtitleLine[];
      if (!Array.isArray(lines) || lines.length === 0) return null;
      return {
        episodeId: row.episode_id,
        language: (row.language as PodcastLanguage) || 'en',
        sourceKind:
          (row.source_kind as PodcastTranscriptRecord['sourceKind']) ||
          'rss_transcript',
        lines,
        updatedAt: row.updated_at,
      };
    } catch {
      return null;
    }
  },

  async saveTranscript(record: PodcastTranscriptRecord): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO podcast_transcripts (episode_id, language, source_kind, lines_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(episode_id) DO UPDATE SET
         language = excluded.language,
         source_kind = excluded.source_kind,
         lines_json = excluded.lines_json,
         updated_at = excluded.updated_at`,
      [
        record.episodeId,
        record.language,
        record.sourceKind,
        JSON.stringify(record.lines),
        record.updatedAt,
      ]
    );
  },
};
