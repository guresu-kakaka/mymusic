import { loadPluginFromCode } from '@/plugins/runtime';

describe('JS Plugin Runtime', () => {
  it('loads a valid PRTS MusicPlugin script and executes search/getMediaSource', async () => {
    const script = `
      module.exports = {
        id: 'demo_free_source',
        name: 'Demo Free Source',
        version: '1.2.0',
        async searchTracks(query) {
          return {
            items: [{ id: 't1', title: query + ' Song', artist: 'Demo Artist' }],
            hasMore: false
          };
        },
        async getMediaSource(track) {
          return { url: 'https://example.com/' + track.id + '.mp3', quality: 'high' };
        }
      };
    `;

    const plugin = loadPluginFromCode(script);
    expect(plugin.id).toBe('demo_free_source');
    expect(plugin.name).toBe('Demo Free Source');

    const res = await plugin.searchTracks('Ambient');
    expect(res.items).toHaveLength(1);
    expect(res.items[0].pluginId).toBe('demo_free_source');
    expect(res.items[0].title).toBe('Ambient Song');

    const media = await plugin.getMediaSource(res.items[0]);
    expect(media?.url).toBe('https://example.com/t1.mp3');
  });

  it('supports MusicFree-style search() compatibility adapter', async () => {
    const mfScript = `
      module.exports = {
        platform: 'MF Demo',
        version: '0.1.0',
        async search(query) {
          return {
            isEnd: true,
            data: [{ id: 99, title: 'Compat Track', artist: 'Compat Artist', duration: 200 }]
          };
        },
        async getMediaSource() {
          return { url: 'https://example.com/99.mp3' };
        }
      };
    `;

    const plugin = loadPluginFromCode(mfScript);
    const res = await plugin.searchTracks('Compat');
    expect(res.items[0].id).toBe('99');
    expect(res.items[0].durationMs).toBe(200000);
    expect(res.hasMore).toBe(false);
  });

  it('rejects invalid plugin scripts missing required methods', () => {
    expect(() => loadPluginFromCode(`module.exports = { id: 'broken' };`)).toThrow(
      /searchTracks/
    );
  });
});
