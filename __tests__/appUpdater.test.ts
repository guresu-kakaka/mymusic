import {
  buildDirectApkUrl,
  checkAppUpdate,
  compareVersions,
  downloadAndInstallAndroidApk,
  extractChangelogForVersion,
  PHONE_APP_VERSION,
} from '@/services/updater/appUpdater';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: {
    AppInstaller: {
      canRequestPackageInstalls: jest.fn(async () => true),
      openUnknownSourcesSettings: jest.fn(async () => true),
      installApk: jest.fn(async () => 'LAUNCHED'),
    },
  },
}));

const mockDownloadAsync = jest.fn();
const mockCreateDownloadResumable = jest.fn(
  (
    _url: string,
    _dest: string,
    _opts?: unknown,
    cb?: (data: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void
  ) => ({
    downloadAsync: async () => {
      cb?.({ totalBytesWritten: 6_000_000, totalBytesExpectedToWrite: 6_000_000 });
      return mockDownloadAsync();
    },
  })
);
const mockGetInfoAsync = jest.fn();
const mockDeleteAsync = jest.fn(async (_uri?: string, _opts?: unknown) => {});

jest.mock('expo-file-system', () => ({
  cacheDirectory: 'file:///cache/',
  deleteAsync: (uri: string, opts?: unknown) => mockDeleteAsync(uri, opts),
  createDownloadResumable: (
    url: string,
    dest: string,
    opts?: unknown,
    cb?: (data: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void
  ) => mockCreateDownloadResumable(url, dest, opts, cb),
  getInfoAsync: (uri: string) => mockGetInfoAsync(uri),
}));

describe('appUpdater in-app update guarantees', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('keeps PHONE_APP_VERSION unchanged at 1.2.20 and builds exact direct APK URLs', () => {
    expect(PHONE_APP_VERSION).toBe('1.2.20');
    expect(buildDirectApkUrl('1.2.20', false)).toBe(
      'https://github.com/guresu-kakaka/mymusic/releases/download/v1.2.20/OnkyoUnit01-v1.2.20.apk'
    );
    expect(buildDirectApkUrl('hd-v1.0.15', true)).toBe(
      'https://github.com/guresu-kakaka/mymusic/releases/download/hd-v1.0.15/OnkyoUnit01-HD-hd-v1.0.15.apk'
    );
  });

  it('extracts version changelog sections cleanly for Phone and Tablet HD', () => {
    const sampleMd = [
      '### `hd-v1.0.15`（2027-01-02）',
      '- 平板更新内容 A',
      '',
      '### `v1.2.20`（2027-01-02）',
      '- 手机更新内容 B',
    ].join('\n');
    expect(extractChangelogForVersion(sampleMd, '1.0.15', true)).toContain('平板更新内容 A');
    expect(extractChangelogForVersion(sampleMd, '1.2.20', false)).toContain('手机更新内容 B');
    expect(compareVersions('1.2.21', '1.2.20')).toBe(1);
  });

  it('always resolves direct .apk URL even if Release has no uploaded asset yet (never GitHub webpage)', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => [
        {
          tag_name: 'v1.2.21',
          body: '新功能更新',
          html_url: 'https://github.com/guresu-kakaka/mymusic/releases/tag/v1.2.21',
          draft: false,
          assets: [],
        },
      ],
    })) as unknown as typeof fetch;

    const result = await checkAppUpdate('1.2.20');
    expect(result.hasUpdate).toBe(true);
    expect(result.isDirectApk).toBe(true);
    expect(result.downloadUrl).toBe(
      'https://github.com/guresu-kakaka/mymusic/releases/download/v1.2.21/OnkyoUnit01-v1.2.21.apk'
    );
    expect(result.downloadUrl).not.toContain('/releases/tag/');
  });

  it('falls back to mainland raw mirrors when GitHub Releases API is unreachable', async () => {
    let callCount = 0;
    global.fetch = jest.fn(async (url: string) => {
      callCount++;
      if (url.includes('api.github.com')) {
        throw new Error('Network blocked');
      }
      if (url.endsWith('/app.json')) {
        return {
          ok: true,
          json: async () => ({ expo: { version: '1.2.21' } }),
        };
      }
      if (url.endsWith('/CHANGELOG.md')) {
        return {
          ok: true,
          text: async () => '### `v1.2.21`\n- 镜像读取的更新说明',
        };
      }
      return { ok: false };
    }) as unknown as typeof fetch;

    const result = await checkAppUpdate('1.2.20');
    expect(callCount).toBeGreaterThanOrEqual(2);
    expect(result.hasUpdate).toBe(true);
    expect(result.source).toBe('main_branch');
    expect(result.isDirectApk).toBe(true);
    expect(result.releaseNotes).toContain('镜像读取的更新说明');
    expect(result.downloadUrl).toBe(
      'https://github.com/guresu-kakaka/mymusic/releases/download/v1.2.21/OnkyoUnit01-v1.2.21.apk'
    );
  });

  it('rejects HTML error responses from mirror 1 and succeeds on mirror 2 in-app', async () => {
    mockDownloadAsync
      .mockResolvedValueOnce({
        status: 200,
        uri: 'file:///cache/OnkyoUnit01-v1.2.21.apk',
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
      .mockResolvedValueOnce({
        status: 200,
        uri: 'file:///cache/OnkyoUnit01-v1.2.21.apk',
        headers: { 'Content-Type': 'application/vnd.android.package-archive' },
      });
    mockGetInfoAsync.mockResolvedValue({
      exists: true,
      size: 80 * 1024 * 1024,
    });

    const mirrorLabels: string[] = [];
    const res = await downloadAndInstallAndroidApk(
      'https://github.com/guresu-kakaka/mymusic/releases/download/v1.2.21/OnkyoUnit01-v1.2.21.apk',
      '1.2.21',
      (p) => {
        if (p.mirrorLabel) mirrorLabels.push(p.mirrorLabel);
      }
    );

    expect(res.installStatus).toBe('LAUNCHED');
    expect(mockCreateDownloadResumable).toHaveBeenCalledTimes(2);
    expect(mockCreateDownloadResumable.mock.calls[0][0]).toContain('https://gh-proxy.org/');
    expect(mockCreateDownloadResumable.mock.calls[1][0]).toContain('https://ghfast.top/');
    expect(mirrorLabels).toContain('高速镜像线路 1');
    expect(mirrorLabels).toContain('高速镜像线路 2');
  });
});
