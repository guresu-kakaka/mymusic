import { i18n } from './I18n';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { AudioPlayerService } from './AudioPlayerService';
import { StorageService } from '../store/StorageService';
import { buildNeteaseDirectPlaylist, fetchExternalPlaylist } from './PlaylistImporter';
import { searchMscdTracks } from './MscdService';
import { AppSettings, TrackItem, UserPlaylist } from '../model/Types';

export interface IntentPlaybackResult {
  code: number;
  message: string;
}

const TAG = 'IntentPlayback';

function asString(value: Object | undefined | null): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value as string;
  }
  if (typeof value === 'number') {
    return String(value);
  }
  return '';
}

function pickString(param: Record<string, Object>, keys: string[]): string {
  for (let i = 0; i < keys.length; i++) {
    const v = asString(param[keys[i]]);
    if (v.length > 0) {
      return v;
    }
  }
  return '';
}

// PlayMusic 等意图把歌曲实体放在 items[0] 中。
function firstEntity(param: Record<string, Object>): Record<string, Object> | null {
  const items = param['items'];
  if (Array.isArray(items)) {
    const arr = items as Object[];
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] && typeof arr[i] === 'object') {
        return arr[i] as Record<string, Object>;
      }
    }
  }
  return null;
}

/**
 * 意图框架 / HiCar 语音搜播的统一播放入口。
 * 依次处理：车机控制命令 -> 歌名/关键词搜索 -> 歌单实体 -> 冷启动续播。
 */
export class IntentPlaybackService {
  static async handle(param: Record<string, Object>): Promise<IntentPlaybackResult> {
    const player = AudioPlayerService.getInstance();
    const settings: AppSettings = StorageService.getInstance().loadSettings();

    // 1) 车机/系统播控命令（API26 startPlayInfo.controlCommand，或顶层 controlCommand）。
    let control = pickString(param, ['controlCommand', 'action']);
    if (!control) {
      const info = param['startPlayInfo'];
      if (info && typeof info === 'object') {
        control = pickString(info as Record<string, Object>, ['controlCommand']);
      }
    }
    if (control === 'play') {
      await player.togglePlayPause(true);
      return { code: 0, message: 'playing' };
    }
    if (control === 'pause') {
      await player.togglePlayPause(false);
      return { code: 0, message: 'paused' };
    }
    if (control === 'playNext') {
      await player.playNext();
      return { code: 0, message: 'next' };
    }
    if (control === 'playPrevious') {
      await player.playPrevious();
      return { code: 0, message: 'previous' };
    }

    const entity = firstEntity(param);

    // 2) 语音搜播：歌名/关键词（兼容顶层字段与 items[0] 实体字段）。
    let query = pickString(param, [
      'query', 'keyword', 'searchText', 'songName', 'name', 'title', 'displayName',
    ]);
    let artist = pickString(param, ['artistName', 'singerName', 'artist']);
    if (entity) {
      if (!query) {
        query = pickString(entity, ['displayName', 'name', 'title', 'songName']);
      }
      if (!artist) {
        artist = pickString(entity, ['artistName', 'singerName', 'artist']);
      }
    }
    if (query.length > 0) {
      const fullQuery = artist.length > 0 && query.indexOf(artist) < 0
        ? `${query} ${artist}`
        : query;
      hilog.info(0x0000, TAG, `search play: ${fullQuery}`);
      const tracks = await searchMscdTracks(fullQuery, settings, 20);
      if (tracks.length === 0) {
        return { code: 100060401, message: i18n.str($r('app.string.intent_001')) };
      }
      await player.playTrack(tracks[0], settings, tracks);
      return { code: 0, message: 'search playing' };
    }

    // 3) 歌单实体：本地歌单优先，其次网易云在线歌单。
    const entityId = pickString(param, ['entityId', 'playlistId']);
    if (entityId.length > 0) {
      const played = await IntentPlaybackService.playEntityId(entityId, settings);
      if (played) {
        return { code: 0, message: 'playlist playing' };
      }
      return { code: 100060202, message: i18n.str($r('app.string.intent_002')) };
    }

    // 4) 空实体：后台冷启动一键续播；优先内存当前曲，其次最近播放历史。
    const snap = player.getSnapshot();
    if (snap.currentTrack) {
      await player.togglePlayPause(true);
      return { code: 0, message: 'resume' };
    }
    const history = StorageService.getInstance().loadHistory();
    if (history.length > 0) {
      await player.playTrack(history[0], settings, history);
      return { code: 0, message: 'history resume' };
    }
    return { code: 100060401, message: i18n.str($r('app.string.intent_003')) };
  }

  private static async playEntityId(entityId: string, settings: AppSettings): Promise<boolean> {
    const player = AudioPlayerService.getInstance();

    // 本地歌单（按内部 id 或网易云 originId 匹配）。
    const playlists = StorageService.getInstance().loadPlaylists();
    let local: UserPlaylist | null = null;
    for (let i = 0; i < playlists.length; i++) {
      const p = playlists[i];
      if (p.id === entityId || p.originId === entityId) {
        local = p;
        break;
      }
    }
    if (local) {
      const tracks: TrackItem[] = [];
      for (let i = 0; i < local.items.length; i++) {
        const t = local.items[i].track;
        if (t) {
          tracks.push(t);
        }
      }
      if (tracks.length > 0) {
        await player.playTrack(tracks[0], settings, tracks);
        return true;
      }
    }

    // 网易云在线歌单（纯数字 id）：拉详情 -> 用歌曲 id 直接构造可播放队列。
    if (/^\d{5,15}$/.test(entityId)) {
      try {
        const meta = await fetchExternalPlaylist(entityId, 'netease');
        if (meta.tracks && meta.tracks.length > 0) {
          const built = buildNeteaseDirectPlaylist(meta);
          const tracks: TrackItem[] = [];
          for (let i = 0; i < built.items.length; i++) {
            const t = built.items[i].track;
            if (t) {
              tracks.push(t);
            }
          }
          if (tracks.length > 0) {
            await player.playTrack(tracks[0], settings, tracks);
            return true;
          }
        }
      } catch (e) {
        const msg = (e as Error)?.message ?? 'unknown error';
        hilog.warn(0x0000, TAG, `online playlist failed: ${msg}`);
      }
    }
    return false;
  }
}
