import { PlaylistOriginPlatform } from '@/types';
import { withTimeout } from '@/plugins/runtime';

export interface ParsedPlaylistReference {
  platform: Exclude<PlaylistOriginPlatform, 'local'>;
  playlistId: string;
  normalizedUrl: string;
}

export interface RawImportTrack {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
}

export interface ImportedPlaylistMetadata {
  platform: Exclude<PlaylistOriginPlatform, 'local'>;
  originId: string;
  originUrl: string;
  name: string;
  description?: string;
  coverUrl?: string;
  tracks: RawImportTrack[];
  blockedByPlatform?: boolean;
  blockReason?: string;
}

/**
 * Extracts QQ Music or Kugou Music playlist identifier from share links,
 * share text snippets, or direct numeric/gcid IDs.
 */
export function parsePlaylistReference(
  input: string,
  hintPlatform?: Exclude<PlaylistOriginPlatform, 'local'>
): ParsedPlaylistReference | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Extract first URL if the user pasted a full share message ("分享歌单 xxx https://...")
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  // 1. QQ Music URL patterns
  if (/qq\.com/i.test(candidate)) {
    const idMatch =
      candidate.match(/\/playlist\/(\d+)/i) ||
      candidate.match(/[?&](?:id|tid|dissid)=(\d+)/i) ||
      candidate.match(/\/(\d{6,15})(?:\.html)?(?:[?#]|$)/);
    if (idMatch) {
      return {
        platform: 'qq',
        playlistId: idMatch[1],
        normalizedUrl: `https://y.qq.com/n/ryqq/playlist/${idMatch[1]}`,
      };
    }
    // Short link (e.g. c6.y.qq.com/base/fcgi-bin/u?__=...)
    return {
      platform: 'qq',
      playlistId: '',
      normalizedUrl: candidate,
    };
  }

  // 2. Kugou Music URL patterns
  if (/kugou\.com/i.test(candidate)) {
    const gcidMatch = candidate.match(/(gcid_[a-zA-Z0-9]+)/i);
    if (gcidMatch) {
      return {
        platform: 'kugou',
        playlistId: gcidMatch[1],
        normalizedUrl: candidate,
      };
    }
    const idMatch =
      candidate.match(/\/special\/single\/(\d+)/i) ||
      candidate.match(/\/plist\/list\/(\d+)/i) ||
      candidate.match(/[?&](?:specialid|listid|id)=(\d+)/i);
    if (idMatch) {
      return {
        platform: 'kugou',
        playlistId: idMatch[1],
        normalizedUrl: `https://www.kugou.com/yy/special/single/${idMatch[1]}.html`,
      };
    }
    return {
      platform: 'kugou',
      playlistId: '',
      normalizedUrl: candidate,
    };
  }

  // 3. Direct Kugou gcid string
  if (/^gcid_[a-zA-Z0-9]+$/i.test(trimmed)) {
    return {
      platform: 'kugou',
      playlistId: trimmed,
      normalizedUrl: `https://m.kugou.com/share/zlist.html?listid=${trimmed}`,
    };
  }

  // 4. Direct numeric playlist ID with platform hint
  if (/^\d{5,15}$/.test(trimmed)) {
    const platform = hintPlatform ?? 'qq';
    return {
      platform,
      playlistId: trimmed,
      normalizedUrl:
        platform === 'qq'
          ? `https://y.qq.com/n/ryqq/playlist/${trimmed}`
          : `https://www.kugou.com/yy/special/single/${trimmed}.html`,
    };
  }

  return null;
}

function looksLikeAntiBotGate(html: string, status: number): boolean {
  if (status === 403 || status === 429) return true;
  const lower = html.toLowerCase();
  return (
    lower.includes('captcha') ||
    lower.includes('verify you are human') ||
    lower.includes('滑块验证') ||
    lower.includes('安全验证') ||
    lower.includes('人机验证')
  );
}

async function resolveShortRedirect(url: string): Promise<string> {
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
        },
      }),
      8000,
      'Resolve redirect'
    );
    return res.url || url;
  } catch {
    return url;
  }
}

async function fetchQQPlaylistMetadata(
  playlistId: string,
  originUrl: string
): Promise<ImportedPlaylistMetadata> {
  const apiUrl =
    `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg` +
    `?type=1&json=1&utf8=1&onlysong=0&disstid=${encodeURIComponent(playlistId)}&format=json`;

  const res = await withTimeout(
    fetch(apiUrl, {
      headers: {
        Referer: 'https://y.qq.com/',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      },
    }),
    9000,
    'Fetch QQ playlist'
  );

  const text = await res.text();
  if (looksLikeAntiBotGate(text, res.status)) {
    return {
      platform: 'qq',
      originId: playlistId,
      originUrl,
      name: `QQ 歌单 ${playlistId}`,
      tracks: [],
      blockedByPlatform: true,
      blockReason: '当前链接受平台访问限制或安全校验，请改用「文本批量导入」兜底。',
    };
  }

  try {
    const jsonText = text.replace(/^[a-zA-Z0-9_]+\(/, '').replace(/\);?\s*$/, '');
    const data = JSON.parse(jsonText) as {
      cdlist?: Array<{
        dissname?: string;
        desc?: string;
        logo?: string;
        songlist?: Array<{
          songname?: string;
          singer?: Array<{ name?: string }>;
          albumname?: string;
          interval?: number;
        }>;
      }>;
    };

    const cd = data.cdlist?.[0];
    if (!cd || !cd.songlist || cd.songlist.length === 0) {
      return {
        platform: 'qq',
        originId: playlistId,
        originUrl,
        name: cd?.dissname || `QQ 歌单 ${playlistId}`,
        tracks: [],
        blockedByPlatform: true,
        blockReason: '未读取到公开曲目（可能为私密歌单或接口限制），建议使用「文本批量导入」。',
      };
    }

    const tracks: RawImportTrack[] = cd.songlist
      .filter((s) => Boolean(s.songname))
      .map((s) => ({
        title: s.songname!.trim(),
        artist: (s.singer ?? [])
          .map((sg) => sg.name)
          .filter(Boolean)
          .join(' / ') || 'Unknown Artist',
        album: s.albumname || undefined,
        durationMs: s.interval ? s.interval * 1000 : undefined,
      }));

    return {
      platform: 'qq',
      originId: playlistId,
      originUrl,
      name: cd.dissname || `QQ 歌单 ${playlistId}`,
      description: cd.desc,
      coverUrl: cd.logo,
      tracks,
    };
  } catch {
    return {
      platform: 'qq',
      originId: playlistId,
      originUrl,
      name: `QQ 歌单 ${playlistId}`,
      tracks: [],
      blockedByPlatform: true,
      blockReason: 'QQ 音乐返回格式已变更或被风控拦截，请切换「文本批量导入」。',
    };
  }
}

async function fetchKugouPlaylistMetadata(
  playlistId: string,
  originUrl: string
): Promise<ImportedPlaylistMetadata> {
  const apiUrl = `https://m.kugou.com/plist/list/${encodeURIComponent(playlistId)}?json=true`;

  const res = await withTimeout(
    fetch(apiUrl, {
      headers: {
        Referer: 'https://m.kugou.com/',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      },
    }),
    9000,
    'Fetch Kugou playlist'
  );

  const text = await res.text();
  if (looksLikeAntiBotGate(text, res.status)) {
    return {
      platform: 'kugou',
      originId: playlistId,
      originUrl,
      name: `酷狗歌单 ${playlistId}`,
      tracks: [],
      blockedByPlatform: true,
      blockReason: '当前酷狗链接受平台访问限制，请改用「文本批量导入」兜底。',
    };
  }

  try {
    const data = JSON.parse(text) as {
      info?: {
        list?: {
          specialname?: string;
          intro?: string;
          imgurl?: string;
        };
      };
      list?: {
        list?: {
          info?: Array<{
            filename?: string;
            duration?: number;
            remark?: string;
          }>;
        };
      };
    };

    const meta = data.info?.list;
    const rawList = data.list?.list?.info ?? [];
    if (rawList.length === 0) {
      return {
        platform: 'kugou',
        originId: playlistId,
        originUrl,
        name: meta?.specialname || `酷狗歌单 ${playlistId}`,
        tracks: [],
        blockedByPlatform: true,
        blockReason: '未能从酷狗公开接口获取曲目列表，建议使用「文本批量导入」。',
      };
    }

    const tracks: RawImportTrack[] = rawList
      .filter((item) => Boolean(item.filename))
      .map((item) => {
        const parts = item.filename!.split(/\s*-\s*/);
        const artist = parts.length >= 2 ? parts[0].trim() : 'Unknown Artist';
        const title =
          parts.length >= 2 ? parts.slice(1).join(' - ').trim() : item.filename!.trim();
        return {
          title,
          artist,
          album: item.remark || undefined,
          durationMs: item.duration ? item.duration * 1000 : undefined,
        };
      });

    return {
      platform: 'kugou',
      originId: playlistId,
      originUrl,
      name: meta?.specialname || `酷狗歌单 ${playlistId}`,
      description: meta?.intro,
      coverUrl: meta?.imgurl?.replace('{size}', '400'),
      tracks,
    };
  } catch {
    return {
      platform: 'kugou',
      originId: playlistId,
      originUrl,
      name: `酷狗歌单 ${playlistId}`,
      tracks: [],
      blockedByPlatform: true,
      blockReason: '酷狗公开页结构变更或受限，请改用「文本批量导入」。',
    };
  }
}

export async function fetchExternalPlaylist(
  input: string,
  hintPlatform?: Exclude<PlaylistOriginPlatform, 'local'>
): Promise<ImportedPlaylistMetadata> {
  let ref = parsePlaylistReference(input, hintPlatform);
  if (!ref) {
    throw new Error('无法识别歌单链接或 ID，请输入 QQ 音乐 / 酷狗公开歌单链接或纯数字 ID');
  }

  if (!ref.playlistId && /^https?:\/\//i.test(ref.normalizedUrl)) {
    const resolvedUrl = await resolveShortRedirect(ref.normalizedUrl);
    const resolvedRef = parsePlaylistReference(resolvedUrl, ref.platform);
    if (resolvedRef?.playlistId) {
      ref = resolvedRef;
    }
  }

  if (!ref.playlistId) {
    return {
      platform: ref.platform,
      originId: 'unknown',
      originUrl: ref.normalizedUrl,
      name: ref.platform === 'qq' ? 'QQ 导入歌单' : '酷狗导入歌单',
      tracks: [],
      blockedByPlatform: true,
      blockReason: '未能从短链中解析出歌单 ID，请改用完整歌单链接或「文本批量导入」。',
    };
  }

  return ref.platform === 'qq'
    ? fetchQQPlaylistMetadata(ref.playlistId, ref.normalizedUrl)
    : fetchKugouPlaylistMetadata(ref.playlistId, ref.normalizedUrl);
}
