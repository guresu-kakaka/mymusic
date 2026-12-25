import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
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
import {
  APP_REPO_NAME,
  APP_REPO_OWNER,
  CURRENT_APP_VERSION,
  requestAndroidBatteryKeepAlive,
} from '@/services/updater/appUpdater';
import { RecommendationRepo } from '@/db/repositories';
import { AsrProvider, MscdBitrate, ThemeId } from '@/types';
import { formatBytes } from '@/theme/tokens';
import { getCardShadow, THEME_LIST, useTheme } from '@/theme/themes';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { GlassOpacitySlider } from '@/components/GlassOpacitySlider';
import { LanguageSwitcherBar } from '@/components/LanguageSwitcherBar';
import { useI18n } from '@/i18n';

export const SettingsScreen: React.FC = () => {
  const theme = useTheme();
  const { t, themeName, themeSubtitle } = useI18n();
  const cardShadow = getCardShadow(theme);

  const plugins = useAppStore((s) => s.plugins);
  const settings = useAppStore((s) => s.settings);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const setRecommendations = useAppStore((s) => s.setRecommendations);
  const checkingAppUpdate = useAppStore((s) => s.checkingAppUpdate);
  const availableUpdate = useAppStore((s) => s.availableUpdate);
  const downloadingUpdate = useAppStore((s) => s.downloadingUpdate);
  const downloadProgress = useAppStore((s) => s.downloadProgress);
  const downloadedApkUri = useAppStore((s) => s.downloadedApkUri);
  const checkForAppUpdateManual = useAppStore((s) => s.checkForAppUpdateManual);
  const openUpdateModal = useAppStore((s) => s.openUpdateModal);

  const [pluginUrl, setPluginUrl] = useState('');
  const [lastFmKey, setLastFmKey] = useState(settings.lastFmApiKey);
  const [asrProvider, setAsrProvider] = useState<AsrProvider>(settings.asrProvider);
  const [asrApiKey, setAsrApiKey] = useState(settings.asrApiKey);
  const [asrBaseUrl, setAsrBaseUrl] = useState(settings.asrBaseUrl);
  const [asrModel, setAsrModel] = useState(settings.asrModel);
  const [piKey, setPiKey] = useState(settings.podcastIndexApiKey);
  const [piSecret, setPiSecret] = useState(settings.podcastIndexApiSecret);
  const [mscdSiteUrl, setMscdSiteUrl] = useState(settings.mscdSiteUrl);
  const [mscdMetingUrl, setMscdMetingUrl] = useState(settings.mscdMetingBaseUrl);
  const [mscdNeteaseUrl, setMscdNeteaseUrl] = useState(settings.mscdNeteaseBaseUrl);
  const [mscdQuality, setMscdQuality] = useState<MscdBitrate>(settings.mscdQuality);
  const [syncingMscd, setSyncingMscd] = useState(false);
  const [testingMscd, setTestingMscd] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [updatingPlugins, setUpdatingPlugins] = useState(false);
  const [cacheStats, setCacheStats] = useState({ count: 0, totalBytes: 0 });

  const handleUpdateAllPlugins = async () => {
    if (updatingPlugins) return;
    setUpdatingPlugins(true);
    try {
      const results = await PluginManager.updateAllPlugins();
      await refreshPlugins();
      const updated = results.filter((r) => r.status === 'updated');
      const upToDate = results.filter((r) => r.status === 'up_to_date');
      const failed = results.filter((r) => r.status === 'failed');
      const lines = results.map((r) => `• ${r.name}: ${r.message}`);
      Alert.alert(
        '音源脚本检查完成',
        `已更新 ${updated.length} 个 · 已最新 ${upToDate.length} 个 · 失败 ${failed.length} 个\n\n${lines.join('\n')}`
      );
    } catch (err) {
      Alert.alert(
        '检查失败',
        err instanceof Error ? err.message : '无法检查音源脚本更新'
      );
    } finally {
      setUpdatingPlugins(false);
    }
  };

  const handleCheckAppUpdate = async () => {
    if (checkingAppUpdate) return;
    if (downloadingUpdate || downloadedApkUri) {
      openUpdateModal();
      return;
    }
    try {
      await checkForAppUpdateManual();
    } catch (err) {
      Alert.alert(
        '检查更新失败',
        err instanceof Error ? err.message : '网络连接异常，请稍后重试'
      );
    }
  };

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
      Alert.alert(
        '同步成功',
        `Meting: ${synced.metingBase}\n搜索接口: ${synced.neteaseBase}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '同步失败';
      Alert.alert('站点同步失败', msg);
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
        Alert.alert(
          '连通测试通过',
          `${report.detail}${report.sampleTrack ? `\n示例曲目：${report.sampleTrack}` : ''}`
        );
      } else {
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
      Alert.alert('导入成功', `已挂载音源插件：${installed.plugin.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入失败';
      Alert.alert('插件导入失败', msg);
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
        },
      },
    ]);
  };

  const desktopLyricsSupported = DesktopLyricsBridge.isSupported();

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          settings.glassEffectEnabled ? { paddingBottom: 152 } : undefined,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Appearance & Language Switcher */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secAppearance')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <LanguageSwitcherBar theme={theme} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                {t('theme.glassTitle')}
              </Text>
              <Text style={[styles.themeSub, { color: theme.textSecondary }]}>
                {t('theme.glassSub')}
              </Text>
            </View>
            <Switch
              value={settings.glassEffectEnabled}
              onValueChange={(v) => updateSettings({ glassEffectEnabled: v })}
              trackColor={{ false: theme.border, true: theme.primarySoft }}
              thumbColor={settings.glassEffectEnabled ? theme.primary : theme.textMuted}
            />
          </View>
          {settings.glassEffectEnabled ? (
            <GlassOpacitySlider
              value={settings.glassTransparency ?? 62}
              onChange={(v) => updateSettings({ glassTransparency: v })}
              theme={theme}
            />
          ) : null}

          {THEME_LIST.map((item) => {
            const active = item.id === settings.themeId;
            return (
              <Pressable
                key={item.id}
                onPress={() => updateSettings({ themeId: item.id as ThemeId })}
                style={[
                  styles.themeRow,
                  {
                    backgroundColor: active ? theme.primarySoft : theme.surfaceSoft,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <View style={styles.swatchRow}>
                  {item.previewSwatches.map((hex, i) => (
                    <View
                      key={i}
                      style={[
                        styles.swatchDot,
                        {
                          backgroundColor: hex,
                          marginLeft: i === 0 ? 0 : -6,
                        },
                      ]}
                    />
                  ))}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.themeName,
                      { color: theme.textPrimary, fontFamily: item.fontHeading },
                    ]}
                  >
                    {themeName(item.id)}
                  </Text>
                  <Text style={[styles.themeSub, { color: theme.textSecondary }]}>
                    {themeSubtitle(item.id)}
                  </Text>
                </View>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={active ? theme.primary : theme.textMuted}
                />
              </Pressable>
            );
          })}
        </View>

        {/* 2. Desktop Lyrics (Android overlay vs iOS Lock Screen note) */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secLyricsSystem')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          {desktopLyricsSupported ? (
            <>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  {t('settings.desktopLyricsToggle')}
                </Text>
                <Switch
                  value={settings.desktopLyricsEnabled}
                  onValueChange={() => void toggleDesktopLyrics()}
                  trackColor={{ false: theme.surfaceSoft, true: theme.primarySoft }}
                  thumbColor={
                    settings.desktopLyricsEnabled ? theme.primary : theme.textMuted
                  }
                />
              </View>
              {settings.desktopLyricsEnabled ? (
                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                    {t('settings.desktopLyricsLock')}
                  </Text>
                  <Switch
                    value={settings.desktopLyricsLocked}
                    onValueChange={() => void toggleDesktopLyricsLock()}
                    trackColor={{ false: theme.surfaceSoft, true: theme.primarySoft }}
                    thumbColor={
                      settings.desktopLyricsLocked ? theme.primary : theme.textMuted
                    }
                  />
                </View>
              ) : null}
              <Pressable
                style={[
                  styles.outlineBtn,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    borderRadius: theme.radiusPill,
                  },
                ]}
                onPress={() => void DesktopLyricsBridge.requestPermission()}
              >
                <Text style={[styles.outlineBtnText, { color: theme.textPrimary }]}>
                  {t('settings.overlayPermBtn')}
                </Text>
              </Pressable>
              {Platform.OS === 'android' ? (
                <Pressable
                  style={[
                    styles.outlineBtn,
                    {
                      backgroundColor: theme.primarySoft,
                      borderColor: theme.primary,
                      borderRadius: theme.radiusPill,
                    },
                  ]}
                  onPress={async () => {
                    try {
                      const status = await requestAndroidBatteryKeepAlive();
                      if (status === 'ALREADY_IGNORED') {
                        Alert.alert(
                          '已开启后台保活',
                          '当前应用已加入系统电池优化白名单，锁屏可持续播放音乐。'
                        );
                      }
                    } catch {
                      Alert.alert(
                        '提示',
                        '请在系统「应用设置 → 省电策略」中将该应用设为「无限制」。'
                      );
                    }
                  }}
                >
                  <Text style={[styles.outlineBtnText, { color: theme.primary }]}>
                    {t('settings.batteryKeepAlive')}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <View style={styles.iosNoteRow}>
              <Ionicons name="musical-notes" size={20} color={theme.primary} />
              <Text style={[styles.iosNoteText, { color: theme.textSecondary }]}>
                {Platform.OS === 'ios'
                  ? 'iOS 已启用后台音频播放、锁屏封面展示及控制中心切歌控制（iOS 系统不支持第三方全局悬浮歌词窗）。'
                  : '当前运行环境不支持系统悬浮窗歌词。'}
              </Text>
            </View>
          )}
        </View>

        {/* 2.5 Podcast AI Audio Transcription & Podcast Index API */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secPodcastAsr')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t('settings.asrLabel')}
          </Text>
          <View style={styles.qualityRow}>
            {(
              [
                {
                  id: 'groq' as AsrProvider,
                  label: 'Groq (推荐)',
                  url: 'https://api.groq.com/openai/v1',
                  model: 'whisper-large-v3-turbo',
                },
                {
                  id: 'openai' as AsrProvider,
                  label: 'OpenAI',
                  url: 'https://api.openai.com/v1',
                  model: 'whisper-1',
                },
                {
                  id: 'custom' as AsrProvider,
                  label: t('settings.asrCustom'),
                  url: asrBaseUrl,
                  model: asrModel,
                },
              ]
            ).map((p) => {
              const active = asrProvider === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    setAsrProvider(p.id);
                    if (p.id !== 'custom') {
                      setAsrBaseUrl(p.url);
                      setAsrModel(p.model);
                    }
                  }}
                  style={[
                    styles.qualityChip,
                    {
                      backgroundColor: active ? theme.primarySoft : theme.surfaceSoft,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityChipText,
                      { color: active ? theme.primary : theme.textSecondary },
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
            value={asrApiKey}
            onChangeText={setAsrApiKey}
            placeholder="填入 Whisper API Key（如 Groq gsk_... 或 OpenAI sk-...）"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            secureTextEntry
          />

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
            value={asrBaseUrl}
            onChangeText={setAsrBaseUrl}
            placeholder="API Base URL（默认 https://api.groq.com/openai/v1）"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
          />

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
            value={asrModel}
            onChangeText={setAsrModel}
            placeholder="模型名（如 whisper-large-v3-turbo 或 whisper-1）"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary, marginTop: 4 }]}>
            Podcast Index API（选填，Apple 榜单与搜索已免 Key 可用）
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={piKey}
              onChangeText={setPiKey}
              placeholder="Podcast Index Key"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
            />
            <TextInput
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={piSecret}
              onChangeText={setPiSecret}
              placeholder="API Secret"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              secureTextEntry
            />
          </View>

          <Pressable
            style={[
              styles.primaryBtn,
              {
                backgroundColor: theme.primary,
                borderRadius: theme.radiusPill,
              },
            ]}
            onPress={() => {
              updateSettings({
                asrProvider,
                asrApiKey: asrApiKey.trim(),
                asrBaseUrl: asrBaseUrl.trim() || 'https://api.groq.com/openai/v1',
                asrModel: asrModel.trim() || 'whisper-large-v3-turbo',
                podcastIndexApiKey: piKey.trim(),
                podcastIndexApiSecret: piSecret.trim(),
              });
              Alert.alert('已保存', '播客转写与 Podcast Index 配置已生效。');
            }}
          >
            <Text style={[styles.primaryBtnText, { color: theme.textOnPrimary }]}>
              {t('settings.savePodcastBtn')}
            </Text>
          </Pressable>
        </View>

        {/* 3. MSCD Source Settings */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secMscd')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t('settings.mscdSiteLabel')}
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={mscdSiteUrl}
              onChangeText={setMscdSiteUrl}
              placeholder="https://mscdownload.pages.dev/"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
            />
            <Pressable
              disabled={syncingMscd}
              onPress={() => void handleSyncMscdSite()}
              style={[
                styles.primaryChipBtn,
                { backgroundColor: theme.primary, opacity: syncingMscd ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.primaryChipText, { color: theme.textOnPrimary }]}>
                {syncingMscd ? t('settings.syncingBtn') : t('settings.syncBtn')}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t('settings.metingLabel')}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
            value={mscdMetingUrl}
            onChangeText={setMscdMetingUrl}
            placeholder="https://api.qijieya.cn/meting/"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t('settings.neteaseLabel')}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
            value={mscdNeteaseUrl}
            onChangeText={setMscdNeteaseUrl}
            placeholder="https://zm.wwoyun.cn/"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t('settings.qualityLabel')}
          </Text>
          <View style={styles.qualityRow}>
            {(
              [
                { br: 128, label: '128k' },
                { br: 192, label: '192k' },
                { br: 320, label: '320k HQ' },
                { br: 2000, label: t('settings.lossless') },
              ] as Array<{ br: MscdBitrate; label: string }>
            ).map((opt) => {
              const active = mscdQuality === opt.br;
              return (
                <Pressable
                  key={opt.br}
                  onPress={() => setMscdQuality(opt.br)}
                  style={[
                    styles.qualityChip,
                    {
                      backgroundColor: active ? theme.primarySoft : theme.surfaceSoft,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityChipText,
                      { color: active ? theme.primary : theme.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.row}>
            <Pressable
              style={[
                styles.primaryBtn,
                {
                  flex: 1,
                  backgroundColor: theme.primary,
                  borderRadius: theme.radiusPill,
                },
              ]}
              onPress={handleSaveMscdConfig}
            >
              <Text style={[styles.primaryBtnText, { color: theme.textOnPrimary }]}>
                {t('settings.saveMscdBtn')}
              </Text>
            </Pressable>
            <Pressable
              disabled={testingMscd}
              style={[
                styles.outlineBtn,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  borderRadius: theme.radiusPill,
                },
              ]}
              onPress={() => void handleTestMscd()}
            >
              <Text style={[styles.outlineBtnText, { color: theme.textPrimary }]}>
                {testingMscd ? t('settings.testingBtn') : t('settings.testMscdBtn')}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 4. Plugin Manager */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secPlugins')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <View style={styles.row}>
            <TextInput
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={pluginUrl}
              onChangeText={setPluginUrl}
              placeholder={t('settings.pluginUrlPh')}
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
            />
            <Pressable
              disabled={installing}
              onPress={() => void handleInstallUrl()}
              style={[
                styles.primaryChipBtn,
                { backgroundColor: theme.primary, opacity: installing ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.primaryChipText, { color: theme.textOnPrimary }]}>
                {installing ? t('settings.importingBtn') : t('settings.importBtn')}
              </Text>
            </Pressable>
          </View>

          <View style={styles.row}>
            <Pressable
              style={[
                styles.outlineBtn,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  borderRadius: theme.radiusPill,
                },
              ]}
              onPress={() => void handleInstallLocalFile()}
            >
              <Text style={[styles.outlineBtnText, { color: theme.textPrimary }]}>
                {t('settings.importLocalJs')}
              </Text>
            </Pressable>
            <Pressable
              disabled={updatingPlugins}
              style={[
                styles.outlineBtn,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.borderStrong,
                  borderRadius: theme.radiusPill,
                  opacity: updatingPlugins ? 0.6 : 1,
                },
              ]}
              onPress={() => void handleUpdateAllPlugins()}
            >
              <Text style={[styles.outlineBtnText, { color: theme.primary }]}>
                {updatingPlugins
                  ? t('settings.checkingPlugins')
                  : t('settings.updateAllPlugins')}
              </Text>
            </Pressable>
          </View>

          <View style={styles.pluginList}>
            {plugins.map(({ plugin, record }, index) => (
              <View
                key={record.id}
                style={[
                  styles.pluginRow,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.pluginTitleRow}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: record.enabled
                            ? theme.success
                            : theme.textMuted,
                        },
                      ]}
                    />
                    <Text
                      style={[styles.pluginName, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {plugin.name}
                    </Text>
                  </View>
                  <Text style={[styles.pluginMeta, { color: theme.textMuted }]}>
                    {t('settings.pluginMeta', {
                      ver: plugin.version,
                      priority: index + 1,
                      kind: record.isBuiltin
                        ? t('settings.builtin')
                        : t('settings.extension'),
                    })}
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
                    <Ionicons
                      name="arrow-up"
                      size={16}
                      color={theme.textSecondary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      await PluginManager.movePriority(record.id, 'down');
                      await refreshPlugins();
                    }}
                    style={styles.iconBtn}
                  >
                    <Ionicons
                      name="arrow-down"
                      size={16}
                      color={theme.textSecondary}
                    />
                  </Pressable>
                  <Switch
                    value={record.enabled}
                    onValueChange={async (val) => {
                      await PluginManager.setEnabled(record.id, val);
                      await refreshPlugins();
                    }}
                    trackColor={{ false: theme.border, true: theme.primarySoft }}
                    thumbColor={record.enabled ? theme.primary : theme.textMuted}
                  />
                  {!record.isBuiltin ? (
                    <>
                      <Pressable
                        onPress={async () => {
                          const res = await PluginManager.updatePluginFromRemote(record.id);
                          await refreshPlugins();
                          Alert.alert(res.name, res.message);
                        }}
                        style={styles.iconBtn}
                      >
                        <Ionicons
                          name="refresh-outline"
                          size={16}
                          color={theme.primary}
                        />
                      </Pressable>
                      <Pressable
                        onPress={async () => {
                          await PluginManager.uninstall(record.id);
                          await refreshPlugins();
                        }}
                        style={styles.iconBtn}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color={theme.danger}
                        />
                      </Pressable>
                    </>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* 5. Recommendation & Offline Cache */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secCache')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t('settings.lastFmLabel')}
          </Text>
          <View style={styles.row}>
            <TextInput
              style={[
                styles.input,
                {
                  flex: 1,
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={lastFmKey}
              onChangeText={setLastFmKey}
              placeholder="可选：输入 Last.fm API Key"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
            />
            <Pressable
              onPress={() => {
                updateSettings({ lastFmApiKey: lastFmKey.trim() });
                Alert.alert('已保存', '推荐配置已更新。');
              }}
              style={[styles.primaryChipBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={[styles.primaryChipText, { color: theme.textOnPrimary }]}>
                {t('common.save')}
              </Text>
            </Pressable>
          </View>

          <View style={styles.cacheRow}>
            <View>
              <Text style={[styles.cacheTitle, { color: theme.textPrimary }]}>
                {t('lib.offlineCache')}
              </Text>
              <Text style={[styles.cacheMeta, { color: theme.textSecondary }]}>
                {t('settings.cacheStats', {
                  count: cacheStats.count,
                  size: formatBytes(cacheStats.totalBytes),
                })}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={async () => {
                  await RecommendationRepo.clearAll();
                  setRecommendations([]);
                  Alert.alert(t('common.success'), t('settings.resetRec'));
                }}
                style={[
                  styles.smallBtn,
                  { backgroundColor: theme.surfaceSoft, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.smallBtnText, { color: theme.textSecondary }]}>
                  {t('settings.resetRec')}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleClearCache}
                style={[
                  styles.smallBtn,
                  { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
                ]}
              >
                <Text style={[styles.smallBtnText, { color: theme.danger }]}>
                  {t('settings.clearCacheShort')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* 6. App Version & Online Update */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          {t('settings.secUpdate')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <View style={styles.cacheRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cacheTitle, { color: theme.textPrimary }]}>
                音響再生装置 〇一 · v{CURRENT_APP_VERSION}
              </Text>
              <Text style={[styles.cacheMeta, { color: theme.textSecondary }]}>
                {Platform.OS === 'ios'
                  ? t('settings.iosBuildSub')
                  : t('settings.androidBuildSub')}
              </Text>
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
              {t('settings.autoCheckUpdate')}
            </Text>
            <Switch
              value={settings.autoCheckUpdate}
              onValueChange={(v) => updateSettings({ autoCheckUpdate: v })}
              trackColor={{ false: theme.border, true: theme.primarySoft }}
              thumbColor={settings.autoCheckUpdate ? theme.primary : theme.textMuted}
            />
          </View>

          <View style={styles.row}>
            <Pressable
              disabled={checkingAppUpdate}
              onPress={() => void handleCheckAppUpdate()}
              style={[
                styles.outlineBtn,
                {
                  flex: 1,
                  backgroundColor: theme.primary,
                  borderColor: theme.primary,
                  borderRadius: theme.radiusPill,
                  opacity: checkingAppUpdate ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.outlineBtnText, { color: theme.textOnPrimary }]}>
                {checkingAppUpdate
                  ? t('settings.checkingBtn')
                  : downloadingUpdate
                    ? t('settings.bgDownloadingBtn', {
                        pct: downloadProgress?.percent ?? 0,
                      })
                    : downloadedApkUri
                      ? t('settings.apkReadyBtn')
                      : availableUpdate?.hasUpdate
                        ? t('settings.newVerFoundBtn', {
                            ver: availableUpdate.latestVersion,
                          })
                        : t('settings.checkUpdateBtn')}
              </Text>
            </Pressable>

            {Platform.OS === 'ios' ? (
              <Pressable
                onPress={() => {
                  void Linking.openURL(
                    `https://github.com/${APP_REPO_OWNER}/${APP_REPO_NAME}/actions`
                  );
                }}
                style={[
                  styles.outlineBtn,
                  {
                    flex: 1,
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    borderRadius: theme.radiusPill,
                  },
                ]}
              >
                <Text style={[styles.outlineBtnText, { color: theme.textPrimary }]}>
                  {t('settings.viewIpaBuilds')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  sectionHeading: {
    fontSize: 15.5,
    fontWeight: '800',
    marginTop: 4,
    marginLeft: 2,
  },
  card: {
    padding: 15,
    borderWidth: 1,
    gap: 11,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.3,
    gap: 12,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  swatchDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(128,128,128,0.22)',
  },
  themeName: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  themeSub: {
    fontSize: 11,
    marginTop: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchLabel: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  iosNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iosNoteText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  primaryChipBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  qualityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  qualityChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  qualityChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  primaryBtn: {
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  outlineBtn: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pluginList: {
    gap: 8,
    marginTop: 4,
  },
  pluginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  pluginTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pluginName: {
    fontSize: 13.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  pluginMeta: {
    fontSize: 11,
    marginTop: 3,
  },
  pluginControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    padding: 6,
  },
  cacheRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
  },
  cacheTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  cacheMeta: {
    fontSize: 11.5,
    marginTop: 2,
  },
  updatePanel: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  updateTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  updateNotes: {
    fontSize: 12,
    lineHeight: 17,
  },
  updateProgressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  updateProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  smallBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  smallBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
