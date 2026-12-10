import * as SQLite from 'expo-sqlite';

const DB_NAME = 'prts_audio_terminal.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export const SCHEMA_STATEMENTS: string[] = [
  `PRAGMA journal_mode = WAL;`,
  `PRAGMA foreign_keys = ON;`,
  `CREATE TABLE IF NOT EXISTS plugins (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    source_url TEXT,
    code TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    priority INTEGER NOT NULL DEFAULT 100,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY,
    plugin_id TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    cover_url TEXT,
    extra_json TEXT,
    cached_path TEXT,
    cache_size INTEGER NOT NULL DEFAULT 0,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_tracks_plugin_ext ON tracks(plugin_id, external_id);`,
  `CREATE INDEX IF NOT EXISTS idx_tracks_favorite ON tracks(is_favorite);`,
  `CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    cover_url TEXT,
    origin_platform TEXT NOT NULL DEFAULT 'local',
    origin_id TEXT,
    origin_url TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS playlist_tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id TEXT NOT NULL,
    track_id TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    match_status TEXT NOT NULL DEFAULT 'matched',
    raw_title TEXT NOT NULL,
    raw_artist TEXT NOT NULL,
    raw_duration_ms INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
    FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE SET NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_playlist_tracks_pid ON playlist_tracks(playlist_id, position);`,
  `CREATE TABLE IF NOT EXISTS play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id TEXT NOT NULL,
    played_at INTEGER NOT NULL,
    play_duration_ms INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
  );`,
  `CREATE INDEX IF NOT EXISTS idx_play_history_time ON play_history(played_at DESC);`,
  `CREATE TABLE IF NOT EXISTS recommendations_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_date TEXT NOT NULL,
    track_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    score REAL NOT NULL DEFAULT 0,
    seed_info TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
  );`,
  `CREATE INDEX IF NOT EXISTS idx_rec_batch ON recommendations_cache(batch_date);`,
  `CREATE TABLE IF NOT EXISTS podcast_feeds (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    feed_url TEXT NOT NULL UNIQUE,
    artwork_url TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'en',
    category TEXT NOT NULL DEFAULT 'News',
    sort_order INTEGER NOT NULL DEFAULT 100,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'builtin',
    created_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_podcast_feeds_order ON podcast_feeds(sort_order ASC);`,
  `CREATE TABLE IF NOT EXISTS podcast_transcripts (
    episode_id TEXT PRIMARY KEY,
    language TEXT NOT NULL DEFAULT 'en',
    source_kind TEXT NOT NULL DEFAULT 'rss_transcript',
    lines_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
];

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) {
    return dbInstance;
  }
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  for (const sql of SCHEMA_STATEMENTS) {
    await db.execAsync(sql);
  }
  dbInstance = db;
  return db;
}
