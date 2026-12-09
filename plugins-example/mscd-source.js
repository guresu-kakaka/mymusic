/**
 * PRTS Audio Terminal — MSCD (https://mscdownload.pages.dev/) 自定义 JS 音源插件
 * 可在 App 内「SYSTEM -> 音源插件管理」通过本地 .js 文件或 URL 独立导入。
 */
const METING_BASE = 'https://api.qijieya.cn/meting/';
const NETEASE_BASE = 'https://zm.wwoyun.cn/';
const BITRATE = 320;

function toHttps(url) {
  if (!url) return '';
  return url.startsWith('http://') ? 'https://' + url.slice(7) : url;
}

module.exports = {
  id: 'custom_mscd_source',
  name: 'MSCD (mscdownload.pages.dev)',
  version: '1.0.0',
  author: 'PRTS User',
  description: 'MSCD 站点 Meting + Netease 音源插件',
  supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

  async searchTracks(query, page = 1, limit = 20) {
    const offset = Math.max(0, (page - 1) * limit);
    const url =
      `${NETEASE_BASE.replace(/\/+$/, '')}/cloudsearch?keywords=` +
      `${ctx.encodeURIComponent(query)}&type=1&limit=${limit}&offset=${offset}`;
    const res = await ctx.request(url);
    if (!res.ok) return { items: [], hasMore: false };
    const data = res.json();
    const songs = (data && data.result && data.result.songs) || [];
    const items = songs.map((s) => ({
      id: String(s.id),
      title: s.name || 'Unknown',
      artist: (s.ar || []).map((a) => a.name).filter(Boolean).join(' / ') || 'Unknown',
      album: (s.al && s.al.name) || undefined,
      durationMs: s.dt || undefined,
      coverUrl: s.al && s.al.picUrl ? toHttps(s.al.picUrl) : undefined,
    }));
    const total = (data && data.result && data.result.songCount) || items.length;
    return { items, hasMore: offset + items.length < total };
  },

  async getMediaSource(track) {
    const metingUrl =
      `${METING_BASE}?server=netease&type=url&id=` +
      `${ctx.encodeURIComponent(track.id)}&br=${BITRATE}`;
    try {
      const head = await fetch(metingUrl, { method: 'HEAD', redirect: 'follow' });
      if (head && head.url && head.url !== metingUrl) {
        return { url: toHttps(head.url), quality: 'high', mimeType: 'audio/mpeg' };
      }
    } catch (_e) {}
    return { url: toHttps(metingUrl), quality: 'high', mimeType: 'audio/mpeg' };
  },

  async getLyric(track) {
    const url =
      `${METING_BASE}?server=netease&type=lrc&id=${ctx.encodeURIComponent(track.id)}`;
    const res = await ctx.request(url);
    return res.ok ? res.text.trim() || null : null;
  },
};
