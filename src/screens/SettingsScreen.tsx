import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { PluginManager } from '@/plugins/manager';
import {
  syncMscdConfigFromSite,
  testMscdConnectivity,
} from '@/plugins/builtin/mscdPlugin';
import { CacheManager } from '@/services/player/cacheManager';
import { DesktopLyricsBridge } from '@/services/player/desktopLyrics';
import { RecommendationRepo } from '@/db/repositories';
import { MscdBitrate } from '@/types';
import { AKColors, AKFonts, AKSpacing, formatBytes } from '@/theme/tokens';
import {
  GridBackdrop,
  SectionHeader,
  StatusDot,
  TacticalBadge,
  TacticalButton,
} from '@/theme/ArknightsComponents';

export const SettingsScreen: React.FC = () => {
  const plugins = useAppStore((s) => s.plugins);
  const settings = useAppStore((s) => s.settings);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const triggerMascot = useAppStore((s) => s.triggerMascot);
  const setRecommendations = useAppStore((s) => s.setRecommendations);

  const [pluginUrl, setPluginUrl] = useState('');
  const [lastFmKey, setLastFmKey] = useState(settings.lastFmApiKey);
  const [mscdSiteUrl, setMscdSiteUrl] = useState(settings.mscdSiteUrl);
  const [mscdMetingUrl, setMscdMetingUrl] = useState(settings.mscdMetingBaseUrl);
  const [mscdNeteaseUrl, setMscdNeteaseUrl] = useState(settings.mscdNeteaseBaseUrl);
  const [mscdQuality, setMscdQuality] = useState<MscdBitrate>(settings.mscdQuality);
  const [syncingMscd, setSyncingMscd] = useState(false);
  const [testingMscd, setTestingMscd] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [cacheStats, setCacheStats] = useState({ count: 0, totalBytes: 0 });

  const loadCacheStats = async () => {
    setCacheStats(await CacheManager.getStats());
  };

  useEffect(() => {
    void loadCacheStats();
  }, []);

  const handleSaveMscdConfig = () => {
    const nextSite = mscdSiteUrl.trim() || 'https://mscdownload.pages.dev/';
    const nextMeting = mscdMetingUrl.trim() || 'https://api.qijieya.cn/meting/';
    const nextNetease = mscdNeteaseUrl.trim() || 'https://zm.wwoyun.cn/';
    updateSettings({
      mscdSiteUrl: nextSite,
      mscdMetingBaseUrl: nextMeting,
      mscdNeteaseBaseUrl: nextNetease,
      mscdQuality,
    });
    setMscdSiteUrl(nextSite);
    setMscdMetingUrl(nextMeting);
    setMscdNeteaseUrl(nextNetease);
    triggerMascot('plugin_update', 'PRTS // MSCD 音源参数已保存生效。');
    Alert.alert('已保存', 'MSCD 音源站点与音质设置已更新。');
  };

  const handleSyncMscdSite = async () => {
    setSyncingMscd(true);
    try {
      const synced = await syncMscdConfigFromSite(mscdSiteUrl);
      setMscdSiteUrl(synced.siteUrl);
      setMscdMetingUrl(synced.metingBase);
      setMscdNeteaseUrl(synced.neteaseBase);
      updateSettings({
        mscdSiteUrl: synced.siteUrl,
        mscdMetingBaseUrl: synced.metingBase,
        mscdNeteaseBaseUrl: synced.neteaseBase,
        mscdQuality,
      });
      triggerMascot('plugin_update', 'PRTS // 已从 MSCD 站点同步最新后端地址！');
      Alert.alert(
        '同步成功',
        `Meting: ${synced.metingBase}\n搜索接口: ${synced.neteaseBase}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '同步失败';
      Alert.alert('站点同步失败', msg);
      triggerMascot('source_error', `PRTS // ${msg}`);
    } finally {
      setSyncingMscd(false);
    }
  };

  const handleTestMscd = async () => {
    updateSettings({
      mscdSiteUrl: mscdSiteUrl.trim() || 'https://mscdownload.pages.dev/',
      mscdMetingBaseUrl: mscdMetingUrl.trim() || 'https://api.qijieya.cn/meting/',
      mscdNeteaseBaseUrl: mscdNeteaseUrl.trim() || 'https://zm.wwoyun.cn/',
      mscdQuality,
    });
    setTestingMscd(true);
    try {
      const report = await testMscdConnectivity();
      if (report.ok) {
        triggerMascot('import_done', `PRTS // MSCD 音源连通测试通过（${report.latencyMs}ms）`);
        Alert.alert(
          '连通测试通过',
          `${report.detail}${report.sampleTrack ? `\n示例曲目：${report.sampleTrack}` : ''}`
        );
      } else {
        triggerMascot('source_error', `PRTS // ${report.detail}`);
        Alert.alert('连通测试异常', report.detail);
      }
    } finally {
      setTestingMscd(false);
    }
  };

  const handleInstallUrl = async () => {
    if (!pluginUrl.trim()) return;
    setInstalling(true);
    try {
      const installed = await PluginManager.installFromUrl(pluginUrl.trim());
      setPluginUrl('');
      await refreshPlugins();
      triggerMascot(
        'plugin_update',
        `PRTS // 音源插件「${installed.plugin.name}」挂载成功！`
      );
      Alert.alert('导入成功', `已挂载音源插件：${installed.plugin.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入失败';
      Alert.alert('插件导入失败', msg);
      triggerMascot('source_error', `PRTS // ${msg}`);
    } finally {
      setInstalling(false);
    }
  };

  const handleInstallLocalFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/javascript', 'text/javascript', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const code = await FileSystem.readAsStringAsync(res.assets[0].uri);
      const installed = await PluginManager.installFromCode(code, null);
      await refreshPlugins();
      triggerMascot(
        'plugin_update',
        `PRTS // 本地音源插件「${installed.plugin.name}」已加载！`
      );
      Alert.alert('导入成功', `已加载本地插件：${installed.plugin.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '本地插件解析失败';
      Alert.alert('导入失败', msg);
    }
  };

  const handleClearCache = () => {
    Alert.alert('清理离线缓存', '确定清空全部离线音频文件吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: async () => {
          await CacheManager.clearAll();
          await loadCacheStats();
          await refreshLibrary();
          triggerMascot('import_done', 'PRTS // 离线缓存仓已彻底释放。');
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <GridBackdrop />
      <ScrollView contentContainerStyle={styles.content}>
        {/* 1. Desktop Lyrics Overlay */}
        <SectionHeader
          code="悬浮歌词"
          title="桌面歌词设置"
        />
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>开启桌面歌词（切到桌面/其他应用持续显示）</Text>
            <Switch
              value={settings.desktopLyricsEnabled}
              onValueChange={() => void toggleDesktopLyrics()}
              trackColor={{ false: AKColors.bgElevated, true: AKColors.cyanDim }}
              thumbColor={settings.desktopLyricsEnabled ? AKColors.cyan : AKColors.textMuted}
            />
          </View>
          {settings.desktopLyricsEnabled ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>锁定悬浮窗位置（开启后不遮挡点击操作）</Text>
              <Switch
                value={settings.desktopLyricsLocked}
                onValueChange={() => void toggleDesktopLyricsLock()}
                trackColor={{ false: AKColors.bgElevated, true: AKColors.yellowDim }}
                thumbColor={settings.desktopLyricsLocked ? AKColors.yellow : AKColors.textMuted}
              />
            </View>
          ) : null}
          <TacticalButton
            label="打开系统悬浮窗权限设置"
            variant="outline"
            onPress={() => void DesktopLyricsBridge.requestPermission()}
          />
        </View>

        {/* 2. MSCD Configurable Source */}
        <SectionHeader
          code="音源站点"
          title="MSCD 音源站点配置"
        />

        <View style={styles.card}>
          <Text style={styles.fieldLabel}>
            音源站点地址（支持从站点 config.js 自动同步后端地址）
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={mscdSiteUrl}
              onChangeText={setMscdSiteUrl}
              placeholder="https://mscdownload.pages.dev/"
              placeholderTextColor={AKColors.textMuted}
              autoCapitalize="none"
            />
            <TacticalButton
              label={syncingMscd ? '同步中' : '同步配置'}
              variant="accent"
              disabled={syncingMscd}
              onPress={() => void handleSyncMscdSite()}
            />
          </View>

          <Text style={styles.fieldLabel}>Meting 音频 / 歌词接口</Text>
          <TextInput
            style={styles.input}
            value={mscdMetingUrl}
            onChangeText={setMscdMetingUrl}
            placeholder="https://api.qijieya.cn/meting/"
            placeholderTextColor={AKColors.textMuted}
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>搜索 / 详情接口（Netease API）</Text>
          <TextInput
            style={styles.input}
            value={mscdNeteaseUrl}
            onChangeText={setMscdNeteaseUrl}
            placeholder="https://zm.wwoyun.cn/"
            placeholderTextColor={AKColors.textMuted}
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>首选音质</Text>
          <View style={styles.qualityRow}>
            {(
              [
                { br: 128, label: '128k 标准' },
                { br: 192, label: '192k 较高' },
                { br: 320, label: '320k HQ' },
                { br: 2000, label: '无损' },
              ] as Array<{ br: MscdBitrate; label: string }>
            ).map((opt) => {
              const active = mscdQuality === opt.br;
              return (
                <Pressable
                  key={opt.br}
                  onPress={() => setMscdQuality(opt.br)}
                  style={[
                    styles.qualityChip,
                    active && styles.qualityChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityChipText,
                      active && styles.qualityChipTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <TacticalButton
                label="保存音源设置"
                variant="primary"
                onPress={handleSaveMscdConfig}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TacticalButton
                label={testingMscd ? '测试中...' : '测试连通性'}
                variant="outline"
                disabled={testingMscd}
                onPress={() => void handleTestMscd()}
              />
            </View>
          </View>
        </View>

        {/* 3. Plugin Manager */}
        <SectionHeader
          code="音源插件"
          title="音源插件管理"
        />

        <View style={styles.card}>
          <Text style={styles.fieldLabel}>
            导入自定义 JS 音源插件（兼容 PRTS / MusicFree / LX Music 洛雪音源 URL 或本地 .js）
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={pluginUrl}
              onChangeText={setPluginUrl}
              placeholder="粘贴 .js 插件或 LX Music 洛雪音源 URL"
              placeholderTextColor={AKColors.textMuted}
              autoCapitalize="none"
            />
            <TacticalButton
              label={installing ? '挂载中' : 'URL 导入'}
              variant="accent"
              disabled={installing}
              onPress={() => void handleInstallUrl()}
            />
          </View>
          <TacticalButton
            label="从本地选择 .js 插件文件"
            variant="outline"
            onPress={() => void handleInstallLocalFile()}
          />
        </View>

        {plugins.map(({ plugin, record }, index) => (
          <View key={record.id} style={styles.pluginRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.pluginTitleRow}>
                <StatusDot
                  active={record.enabled}
                  color={record.enabled ? AKColors.cyan : AKColors.textMuted}
                />
                <Text style={styles.pluginName}>{plugin.name}</Text>
                <TacticalBadge
                  label={record.isBuiltin ? '内置' : '扩展'}
                  tone={record.isBuiltin ? 'cyan' : 'yellow'}
                />
              </View>
              <Text style={styles.pluginMeta}>
                版本 {plugin.version} · 优先级 {index + 1}
              </Text>
            </View>

            <View style={styles.pluginControls}>
              <Pressable
                onPress={async () => {
                  await PluginManager.movePriority(record.id, 'up');
                  await refreshPlugins();
                }}
                style={styles.iconBtn}
              >
                <Ionicons name="arrow-up" size={16} color={AKColors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={async () => {
                  await PluginManager.movePriority(record.id, 'down');
                  await refreshPlugins();
                }}
                style={styles.iconBtn}
              >
                <Ionicons name="arrow-down" size={16} color={AKColors.textSecondary} />
              </Pressable>
              <Switch
                value={record.enabled}
                onValueChange={async (val) => {
                  await PluginManager.setEnabled(record.id, val);
                  await refreshPlugins();
                }}
                trackColor={{ false: AKColors.bgElevated, true: AKColors.cyanDim }}
                thumbColor={record.enabled ? AKColors.cyan : AKColors.textMuted}
              />
              {!record.isBuiltin ? (
                <Pressable
                  onPress={async () => {
                    await PluginManager.uninstall(record.id);
                    await refreshPlugins();
                  }}
                  style={styles.iconBtn}
                >
                  <Ionicons name="trash-outline" size={16} color={AKColors.danger} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}

        {/* 4. Mascot & Arknights Terminal Settings */}
        <SectionHeader
          code="看板娘"
          title="看板娘与终端设定"
        />
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>启用看板娘（首页与悬浮贴边）</Text>
            <Switch
              value={settings.mascotVisible}
              onValueChange={(v) => updateSettings({ mascotVisible: v })}
              trackColor={{ false: AKColors.bgElevated, true: AKColors.cyanDim }}
              thumbColor={settings.mascotVisible ? AKColors.cyan : AKColors.textMuted}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>启用 rig.json 呼吸与节奏微动效</Text>
            <Switch
              value={settings.mascotMotionEnabled}
              onValueChange={(v) => updateSettings({ mascotMotionEnabled: v })}
              trackColor={{ false: AKColors.bgElevated, true: AKColors.cyanDim }}
              thumbColor={
                settings.mascotMotionEnabled ? AKColors.cyan : AKColors.textMuted
              }
            />
          </View>
        </View>

        {/* 5. Recommendation Graph Config */}
        <SectionHeader
          code="推荐增强"
          title="推荐图谱增强（可选）"
        />
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>
            默认已启用免 Key 的 MusicBrainz 图谱；填写免费 Last.fm API Key 可进一步提升相似推荐精度
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={lastFmKey}
              onChangeText={setLastFmKey}
              placeholder="可选：输入 Last.fm API Key"
              placeholderTextColor={AKColors.textMuted}
              autoCapitalize="none"
            />
            <TacticalButton
              label="保存"
              variant="primary"
              onPress={() => {
                updateSettings({ lastFmApiKey: lastFmKey.trim() });
                Alert.alert('已保存', '推荐引擎配置已更新。');
              }}
            />
          </View>
          <TacticalButton
            label="重置每日推荐缓存"
            variant="outline"
            onPress={async () => {
              await RecommendationRepo.clearAll();
              setRecommendations([]);
              Alert.alert('已重置', '返回首页即可重新计算推荐矩阵。');
            }}
          />
        </View>

        {/* 6. Offline Cache Management */}
        <SectionHeader code="离线存储" title="离线缓存管理" />
        <View style={styles.card}>
          <Text style={styles.cacheText}>
            已缓存曲目：{cacheStats.count} 首 · 占用空间：
            {formatBytes(cacheStats.totalBytes)}
          </Text>
          <TacticalButton
            label="清空全部离线缓存"
            variant="danger"
            onPress={handleClearCache}
          />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
  },
  content: {
    padding: AKSpacing.lg,
    paddingBottom: 110,
    gap: 12,
  },
  card: {
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    padding: 12,
    gap: 10,
    marginBottom: 8,
  },
  fieldLabel: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
    lineHeight: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    backgroundColor: AKColors.bgDeep,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    color: AKColors.textPrimary,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
  },
  pluginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
    padding: 10,
    marginBottom: 8,
  },
  pluginTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pluginName: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  pluginMeta: {
    fontFamily: AKFonts.mono,
    color: AKColors.textMuted,
    fontSize: 10,
    marginTop: 4,
  },
  pluginControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    padding: 5,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: {
    color: AKColors.textPrimary,
    fontSize: 13,
    flex: 1,
  },
  cacheText: {
    fontFamily: AKFonts.mono,
    color: AKColors.textPrimary,
    fontSize: 12,
  },
  qualityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  qualityChip: {
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    backgroundColor: AKColors.bgDeep,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  qualityChipActive: {
    borderColor: AKColors.cyan,
    backgroundColor: AKColors.cyanDim,
  },
  qualityChipText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
  },
  qualityChipTextActive: {
    color: AKColors.cyan,
    fontWeight: '700',
  },
});
