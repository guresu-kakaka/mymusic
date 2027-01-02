import {
  LocalTrack,
  MatchStatus,
  PlayHistoryRecord,
  Playlist,
  PlaylistOriginPlatform,
  PlaylistTrackItem,
  PluginRecord,
  RecommendationItem,
  TrackMeta,
} from '@/types';
import { getDatabase } from './schema';

interface TrackRow {
  id: string;
  plugin_id: string;
  external_id: string;
  title: string;
  artist: string;
  album: string | null;
  duration_ms: number;
  cover_url: string | null;
  extra_json: string | null;
  cached_path: string | null;
  cache_size: number;
  is_favorite: number;
  created_at: number;
}

function mapTrackRow(row: TrackRow): LocalTrack {
  return {
    id: row.id,
    pluginId: row.plugin_id,
    externalId: row.external_id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    durationMs: row.duration_ms,
    coverUrl: row.cover_url,
    extraJson: row.extra_json,
    cachedPath: row.cached_path,
    cacheSize: row.cache_size,
    isFavorite: row.is_favorite === 1,
    createdAt: row.created_at,
  };
}

export function buildLocalTrackId(pluginId: string, externalId: string): string {
  return `${pluginId}::${externalId}`;
}

export function localTrackToMeta(track: LocalTrack): TrackMeta {
  let extra: Record<string, unknown> | undefined;
  if (track.extraJson) {
    try {
      extra = JSON.parse(track.extraJson) as Record<string, unknown>;
    } catch {
      extra = undefined;
    }
  }
  return {
    id: track.externalId,
    pluginId: track.pluginId,
    title: track.title,
    artist: track.artist,
    album: track.album ?? undefined,
    durationMs: track.durationMs,
    coverUrl: track.coverUrl ?? undefined,
    extra,
  };
}

export const PluginRepo = {
  async listAll(): Promise<PluginRecord[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      version: string;
      source_url: string | null;
      code: string;
      enabled: number;
      priority: number;
      is_builtin: number;
      created_at: number;
    }>('SELECT * FROM plugins ORDER BY priority ASC, created_at ASC');
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      version: r.version,
      sourceUrl: r.source_url,
      code: r.code,
      enabled: r.enabled === 1,
      priority: r.priority,
      isBuiltin: r.is_builtin === 1,
      createdAt: r.created_at,
    }));
  },

  async upsert(record: PluginRecord): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO plugins (id, name, version, source_url, code, enabled, priority, is_builtin, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         version = excluded.version,
         source_url = excluded.source_url,
         code = excluded.code,
         enabled = excluded.enabled,
         priority = excluded.priority`,
      [
        record.id,
        record.name,
        record.version,
        record.sourceUrl,
        record.code,
        record.enabled ? 1 : 0,
        record.priority,
        record.isBuiltin ? 1 : 0,
        record.createdAt,
      ]
    );
  },

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('UPDATE plugins SET enabled = ? WHERE id = ?', [
      enabled ? 1 : 0,
      id,
    ]);
  },

  async setPriority(id: string, priority: number): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('UPDATE plugins SET priority = ? WHERE id = ?', [
      priority,
      id,
    ]);
  },

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM plugins WHERE id = ? AND is_builtin = 0', [id]);
  },
};

export const TrackRepo = {
  async upsertFromMeta(meta: TrackMeta): Promise<LocalTrack> {
    const db = await getDatabase();
    const id = buildLocalTrackId(meta.pluginId, meta.id);
    const now = Date.now();
    const extraJson = meta.extra ? JSON.stringify(meta.extra) : null;

    await db.runAsync(
      `INSERT INTO tracks (
        id, plugin_id, external_id, title, artist, album, duration_ms, cover_url, extra_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        artist = excluded.artist,
        album = COALESCE(excluded.album, tracks.album),
        duration_ms = CASE WHEN excluded.duration_ms > 0 THEN excluded.duration_ms ELSE tracks.duration_ms END,
        cover_url = COALESCE(excluded.cover_url, tracks.cover_url),
        extra_json = COALESCE(excluded.extra_json, tracks.extra_json)`,
      [
        id,
        meta.pluginId,
        meta.id,
        meta.title,
        meta.artist,
        meta.album ?? null,
        meta.durationMs ?? 0,
        meta.coverUrl ?? null,
        extraJson,
        now,
      ]
    );

    const row = await db.getFirstAsync<TrackRow>(
      'SELECT * FROM tracks WHERE id = ?',
      [id]
    );
    if (!row) {
      throw new Error(`Failed to load upserted track ${id}`);
    }
    return mapTrackRow(row);
  },

  async getById(id: string): Promise<LocalTrack | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<TrackRow>(
      'SELECT * FROM tracks WHERE id = ?',
      [id]
    );
    return row ? mapTrackRow(row) : null;
  },

  async listFavorites(): Promise<LocalTrack[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TrackRow>(
      'SELECT * FROM tracks WHERE is_favorite = 1 ORDER BY created_at DESC'
    );
    return rows.map(mapTrackRow);
  },

  async listCached(): Promise<LocalTrack[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TrackRow>(
      'SELECT * FROM tracks WHERE cached_path IS NOT NULL AND cached_path != "" ORDER BY created_at DESC'
    );
    return rows.map(mapTrackRow);
  },

  async listAll(limit = 500): Promise<LocalTrack[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TrackRow>(
      'SELECT * FROM tracks ORDER BY created_at DESC LIMIT ?',
      [limit]
    );
    return rows.map(mapTrackRow);
  },

  async toggleFavorite(id: string, isFavorite: boolean): Promise<void> {
    const db = await getDatabase();
    if (isFavorite) {
      // Bump created_at so newly favorited tracks (including previously played ones) appear at the very top
      await db.runAsync(
        'UPDATE tracks SET is_favorite = 1, created_at = ? WHERE id = ?',
        [Date.now(), id]
      );
    } else {
      await db.runAsync('UPDATE tracks SET is_favorite = 0 WHERE id = ?', [id]);
    }
  },

  async updateCacheInfo(
    id: string,
    cachedPath: string | null,
    cacheSize: number
  ): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE tracks SET cached_path = ?, cache_size = ? WHERE id = ?',
      [cachedPath, cacheSize, id]
    );
  },

  async clearAllCacheRecords(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('UPDATE tracks SET cached_path = NULL, cache_size = 0');
  },
};

export const PlaylistRepo = {
  async listAll(): Promise<Playlist[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      description: string | null;
      cover_url: string | null;
      origin_platform: PlaylistOriginPlatform;
      origin_id: string | null;
      origin_url: string | null;
      created_at: number;
      updated_at: number;
      track_count: number;
    }>(
      `SELECT p.*, COUNT(pt.id) AS track_count
       FROM playlists p
       LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
       GROUP BY p.id
       ORDER BY p.updated_at DESC`
    );

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      coverUrl: r.cover_url,
      originPlatform: r.origin_platform,
      originId: r.origin_id,
      originUrl: r.origin_url,
      trackCount: r.track_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async getById(id: string): Promise<Playlist | null> {
    const db = await getDatabase();
    const r = await db.getFirstAsync<{
      id: string;
      name: string;
      description: string | null;
      cover_url: string | null;
      origin_platform: PlaylistOriginPlatform;
      origin_id: string | null;
      origin_url: string | null;
      created_at: number;
      updated_at: number;
    }>('SELECT * FROM playlists WHERE id = ?', [id]);
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      coverUrl: r.cover_url,
      originPlatform: r.origin_platform,
      originId: r.origin_id,
      originUrl: r.origin_url,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  },

  async create(input: {
    id?: string;
    name: string;
    description?: string | null;
    coverUrl?: string | null;
    originPlatform?: PlaylistOriginPlatform;
    originId?: string | null;
    originUrl?: string | null;
  }): Promise<Playlist> {
    const db = await getDatabase();
    const now = Date.now();
    const id = input.id ?? `pl_${now}_${Math.random().toString(36).slice(2, 8)}`;

    await db.runAsync(
      `INSERT INTO playlists (id, name, description, cover_url, origin_platform, origin_id, origin_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.name,
        input.description ?? null,
        input.coverUrl ?? null,
        input.originPlatform ?? 'local',
        input.originId ?? null,
        input.originUrl ?? null,
        now,
        now,
      ]
    );

    return {
      id,
      name: input.name,
      description: input.description ?? null,
      coverUrl: input.coverUrl ?? null,
      originPlatform: input.originPlatform ?? 'local',
      originId: input.originId ?? null,
      originUrl: input.originUrl ?? null,
      trackCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  },

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM playlists WHERE id = ?', [id]);
  },

  async getTracks(playlistId: string): Promise<PlaylistTrackItem[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      pt_id: number;
      playlist_id: string;
      track_id: string | null;
      position: number;
      match_status: MatchStatus;
      raw_title: string;
      raw_artist: string;
      raw_duration_ms: number;
      t_id: string | null;
      t_plugin_id: string | null;
      t_external_id: string | null;
      t_title: string | null;
      t_artist: string | null;
      t_album: string | null;
      t_duration_ms: number | null;
      t_cover_url: string | null;
      t_extra_json: string | null;
      t_cached_path: string | null;
      t_cache_size: number | null;
      t_is_favorite: number | null;
      t_created_at: number | null;
    }>(
      `SELECT
         pt.id AS pt_id,
         pt.playlist_id,
         pt.track_id,
         pt.position,
         pt.match_status,
         pt.raw_title,
         pt.raw_artist,
         pt.raw_duration_ms,
         t.id AS t_id,
         t.plugin_id AS t_plugin_id,
         t.external_id AS t_external_id,
         t.title AS t_title,
         t.artist AS t_artist,
         t.album AS t_album,
         t.duration_ms AS t_duration_ms,
         t.cover_url AS t_cover_url,
         t.extra_json AS t_extra_json,
         t.cached_path AS t_cached_path,
         t.cache_size AS t_cache_size,
         t.is_favorite AS t_is_favorite,
         t.created_at AS t_created_at
       FROM playlist_tracks pt
       LEFT JOIN tracks t ON pt.track_id = t.id
       WHERE pt.playlist_id = ?
       ORDER BY pt.position ASC, pt.id ASC`,
      [playlistId]
    );

    return rows.map((r) => ({
      id: r.pt_id,
      playlistId: r.playlist_id,
      trackId: r.track_id,
      position: r.position,
      matchStatus: r.match_status,
      rawTitle: r.raw_title,
      rawArtist: r.raw_artist,
      rawDurationMs: r.raw_duration_ms,
      track: r.t_id
        ? {
            id: r.t_id,
            pluginId: r.t_plugin_id ?? '',
            externalId: r.t_external_id ?? '',
            title: r.t_title ?? r.raw_title,
            artist: r.t_artist ?? r.raw_artist,
            album: r.t_album,
            durationMs: r.t_duration_ms ?? r.raw_duration_ms,
            coverUrl: r.t_cover_url,
            extraJson: r.t_extra_json,
            cachedPath: r.t_cached_path,
            cacheSize: r.t_cache_size ?? 0,
            isFavorite: r.t_is_favorite === 1,
            createdAt: r.t_created_at ?? 0,
          }
        : null,
    }));
  },

  async shiftPositions(playlistId: string, delta: number): Promise<void> {
    if (delta <= 0) return;
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE playlist_tracks SET position = position + ? WHERE playlist_id = ?',
      [delta, playlistId]
    );
  },

  async prependTrackItem(item: {
    playlistId: string;
    trackId: string | null;
    matchStatus: MatchStatus;
    rawTitle: string;
    rawArtist: string;
    rawDurationMs?: number;
  }): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE playlist_tracks SET position = position + 1 WHERE playlist_id = ?',
      [item.playlistId]
    );
    await db.runAsync(
      `INSERT INTO playlist_tracks (playlist_id, track_id, position, match_status, raw_title, raw_artist, raw_duration_ms)
       VALUES (?, ?, 0, ?, ?, ?, ?)`,
      [
        item.playlistId,
        item.trackId,
        item.matchStatus,
        item.rawTitle,
        item.rawArtist,
        item.rawDurationMs ?? 0,
      ]
    );
    await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [
      Date.now(),
      item.playlistId,
    ]);
  },

  async addTrackItem(item: {
    playlistId: string;
    trackId: string | null;
    position: number;
    matchStatus: MatchStatus;
    rawTitle: string;
    rawArtist: string;
    rawDurationMs?: number;
  }): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO playlist_tracks (playlist_id, track_id, position, match_status, raw_title, raw_artist, raw_duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        item.playlistId,
        item.trackId,
        item.position,
        item.matchStatus,
        item.rawTitle,
        item.rawArtist,
        item.rawDurationMs ?? 0,
      ]
    );
    await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [
      Date.now(),
      item.playlistId,
    ]);
  },

  async updateItemMatch(
    itemId: number,
    trackId: string | null,
    matchStatus: MatchStatus
  ): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE playlist_tracks SET track_id = ?, match_status = ? WHERE id = ?',
      [trackId, matchStatus, itemId]
    );
  },

  async removeItem(itemId: number): Promise<void> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ playlist_id: string }>(
      'SELECT playlist_id FROM playlist_tracks WHERE id = ?',
      [itemId]
    );
    await db.runAsync('DELETE FROM playlist_tracks WHERE id = ?', [itemId]);
    if (row?.playlist_id) {
      await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [
        Date.now(),
        row.playlist_id,
      ]);
    }
  },

  async listAllRawEntries(): Promise<
    Array<{
      playlistId: string;
      playlistName: string;
      rawTitle: string;
      rawArtist: string;
      trackId: string | null;
    }>
  > {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      playlist_id: string;
      playlist_name: string;
      raw_title: string;
      raw_artist: string;
      track_id: string | null;
    }>(
      `SELECT pt.playlist_id, p.name AS playlist_name, pt.raw_title, pt.raw_artist, pt.track_id
       FROM playlist_tracks pt
       JOIN playlists p ON pt.playlist_id = p.id`
    );
    return rows.map((r) => ({
      playlistId: r.playlist_id,
      playlistName: r.playlist_name,
      rawTitle: r.raw_title,
      rawArtist: r.raw_artist,
      trackId: r.track_id,
    }));
  },
};

export const PlayHistoryRepo = {
  async record(entry: {
    trackId: string;
    playDurationMs: number;
    completed: boolean;
    skipped: boolean;
  }): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO play_history (track_id, played_at, play_duration_ms, completed, skipped)
       VALUES (?, ?, ?, ?, ?)`,
      [
        entry.trackId,
        Date.now(),
        entry.playDurationMs,
        entry.completed ? 1 : 0,
        entry.skipped ? 1 : 0,
      ]
    );
  },

  async listRecent(limit = 200): Promise<
    Array<PlayHistoryRecord & { title: string; artist: string }>
  > {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: number;
      track_id: string;
      played_at: number;
      play_duration_ms: number;
      completed: number;
      skipped: number;
      title: string;
      artist: string;
    }>(
      `SELECT h.*, t.title, t.artist
       FROM play_history h
       JOIN tracks t ON h.track_id = t.id
       ORDER BY h.played_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map((r) => ({
      id: r.id,
      trackId: r.track_id,
      playedAt: r.played_at,
      playDurationMs: r.play_duration_ms,
      completed: r.completed === 1,
      skipped: r.skipped === 1,
      title: r.title,
      artist: r.artist,
    }));
  },

  async listRecentTracks(limit = 60): Promise<LocalTrack[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TrackRow>(
      `SELECT t.*
       FROM tracks t
       JOIN (
         SELECT track_id, MAX(played_at) AS last_played
         FROM play_history
         GROUP BY track_id
       ) h ON t.id = h.track_id
       ORDER BY h.last_played DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map(mapTrackRow);
  },
};

export const RecommendationRepo = {
  async getByBatchDate(batchDate: string): Promise<RecommendationItem[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: number;
      batch_date: string;
      track_id: string;
      reason: string;
      score: number;
      seed_info: string;
      t_id: string;
      t_plugin_id: string;
      t_external_id: string;
      t_title: string;
      t_artist: string;
      t_album: string | null;
      t_duration_ms: number;
      t_cover_url: string | null;
      t_extra_json: string | null;
      t_cached_path: string | null;
      t_cache_size: number;
      t_is_favorite: number;
      t_created_at: number;
    }>(
      `SELECT r.*,
         t.id AS t_id, t.plugin_id AS t_plugin_id, t.external_id AS t_external_id,
         t.title AS t_title, t.artist AS t_artist, t.album AS t_album,
         t.duration_ms AS t_duration_ms, t.cover_url AS t_cover_url,
         t.extra_json AS t_extra_json, t.cached_path AS t_cached_path,
         t.cache_size AS t_cache_size, t.is_favorite AS t_is_favorite,
         t.created_at AS t_created_at
       FROM recommendations_cache r
       JOIN tracks t ON r.track_id = t.id
       WHERE r.batch_date = ?
       ORDER BY r.score DESC`,
      [batchDate]
    );

    return rows.map((r) => ({
      id: r.id,
      batchDate: r.batch_date,
      trackId: r.track_id,
      reason: r.reason,
      score: r.score,
      seedInfo: r.seed_info,
      track: {
        id: r.t_id,
        pluginId: r.t_plugin_id,
        externalId: r.t_external_id,
        title: r.t_title,
        artist: r.t_artist,
        album: r.t_album,
        durationMs: r.t_duration_ms,
        coverUrl: r.t_cover_url,
        extraJson: r.t_extra_json,
        cachedPath: r.t_cached_path,
        cacheSize: r.t_cache_size,
        isFavorite: r.t_is_favorite === 1,
        createdAt: r.t_created_at,
      },
    }));
  },

  async replaceBatch(
    batchDate: string,
    items: Array<Omit<RecommendationItem, 'id' | 'track'>>
  ): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM recommendations_cache WHERE batch_date = ?', [
      batchDate,
    ]);
    for (const item of items) {
      await db.runAsync(
        `INSERT INTO recommendations_cache (batch_date, track_id, reason, score, seed_info)
         VALUES (?, ?, ?, ?, ?)`,
        [batchDate, item.trackId, item.reason, item.score, item.seedInfo]
      );
    }
  },

  async clearAll(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM recommendations_cache');
  },
};
