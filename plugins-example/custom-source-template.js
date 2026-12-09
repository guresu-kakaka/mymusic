/**
 * PRTS Audio Terminal — 自定义 JS 音源插件开发模板
 * 可通过「系统与插件 -> URL 导入 / 本地 .js 导入」直接挂载。
 */
module.exports = {
  id: 'example_cc_source',
  name: '示例免版税音源',
  version: '1.0.0',
  author: 'Your Name',
  description: '演示如何对接开放 JSON 音频接口',
  supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

  /**
   * @param {string} query 搜索关键词
   * @param {number} page 页码（从 1 开始）
   * @param {number} limit 每页数量
   */
  async searchTracks(query, page = 1, limit = 15) {
    const res = await ctx.request(
      `https://archive.org/advancedsearch.php?q=${ctx.encodeURIComponent(query)}+AND+mediatype:audio&rows=${limit}&page=${page}&output=json`
    );
    const data = res.json();
    const docs = (data.response && data.response.docs) || [];

    return {
      items: docs.map((doc) => ({
        id: doc.identifier,
        title: doc.title || doc.identifier,
        artist: Array.isArray(doc.creator)
          ? doc.creator.join(', ')
          : doc.creator || 'Unknown Artist',
        coverUrl: `https://archive.org/services/img/${ctx.encodeURIComponent(doc.identifier)}`,
      })),
      hasMore: docs.length >= limit,
    };
  },

  /**
   * @param {{ id: string, title: string, artist: string }} track
   */
  async getMediaSource(track) {
    const res = await ctx.request(
      `https://archive.org/metadata/${ctx.encodeURIComponent(track.id)}`
    );
    const meta = res.json();
    const mp3 = (meta.files || []).find((f) => /\.mp3$/i.test(f.name));
    if (!mp3) return null;

    return {
      url: `https://archive.org/download/${ctx.encodeURIComponent(track.id)}/${ctx.encodeURIComponent(mp3.name)}`,
      quality: 'standard',
      mimeType: 'audio/mpeg',
    };
  },

  /**
   * 可选：返回标准 LRC 歌词文本
   */
  async getLyric(_track) {
    return null;
  },
};
