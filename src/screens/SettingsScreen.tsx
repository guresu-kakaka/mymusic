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
  ApkDownloadProgress,
  APP_REPO_NAME,
  APP_REPO_OWNER,
  AppUpdateCheckResult,
  checkAppUpdate,
  CURRENT_APP_VERSION,
  downloadAndInstallAndroidApk,
  isInAppApkInstallSupported,
  triggerInstallLocalApk,
} from '@/services/updater/appUpdater';
import { RecommendationRepo } from '@/db/repositories';
import { AsrProvider, MscdBitrate, ThemeId } from '@/types';
import { formatBytes } from '@/theme/tokens';
import { getCardShadow, THEME_LIST, useTheme } from '@/theme/themes';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';

export const SettingsScreen: React.FC = () => {
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);

  const plugins = useAppStore((s) => s.plugins);
  const settings = useAppStore((s) => s.settings);
  const refreshPlugins = useAppStore((s) => s.refreshPlugins);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const setRecommendations = useAppStore((s) => s.setRecommendations);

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
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateCheckResult | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgress | null>(null);
  const [downloadedApkUri, setDownloadedApkUri] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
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

  const startInAppDownload = async (info: AppUpdateCheckResult) => {
    if (downloadingUpdate) return;
    setDownloadingUpdate(true);
    setUpdateError(null);
    setDownloadedApkUri(null);
    setDownloadProgress({
      bytesWritten: 0,
      totalBytes: 0,
      percent: 0,
      usingMirror: true,
    });
    try {
      const { localUri, installStatus } = await downloadAndInstallAndroidApk(
        info.downloadUrl,
        info.latestVersion,
        (prog) => setDownloadProgress(prog)
      );
      setDownloadedApkUri(localUri);
      if (installStatus === 'NEED_PERMISSION') {
        Alert.alert(
          '需要开启安装权限',
          '请在系统设置中允许「音響再生装置 〇一」安装未知应用，返回后点击下方「立即安装」即可完成更新。'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '安装包下载失败';
      setUpdateError(msg);
      Alert.alert('应用内更新失败', msg);
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleInstallDownloadedApk = async () => {
    if (!downloadedApkUri) return;
    try {
      const status = await triggerInstallLocalApk(downloadedApkUri);
      if (status === 'NEED_PERMISSION') {
        Alert.alert(
          '需要开启安装权限',
          '请允许安装未知应用后再点击「立即安装」。'
        );
      }
    } catch (err) {
      Alert.alert(
        '安装失败',
        err instanceof Error ? err.message : '无法拉起系统安装器'
      );
    }
  };

  const handleCheckAppUpdate = async () => {
    if (checkingAppUpdate || downloadingUpdate) return;
    setCheckingAppUpdate(true);
    setUpdateError(null);
    try {
      const info = await checkAppUpdate();
      if (info.hasUpdate) {
        setAvailableUpdate(info);
        if (Platform.OS === 'android' && info.isDirectApk && isInAppApkInstallSupported()) {
          Alert.alert(
            `发现新版本 v${info.latestVersion}`,
            `当前版本：v${info.currentVersion}\n\n${info.releaseNotes}`,
            [
              { text: '稍后', style: 'cancel' },
              {
                text: '立即在 App 内更新',
                onPress: () => {
                  void startInAppDownload(info);
                },
              },
            ]
          );
        } else {
          Alert.alert(
            `发现新版本 v${info.latestVersion}`,
            `当前版本：v${info.currentVersion}\n\n${info.releaseNotes}`,
            [
              { text: '稍后', style: 'cancel' },
              {
                text: '前往下载',
                onPress: () => {
                  void Linking.openURL(info.downloadUrl);
                },
              },
            ]
          );
        }
      } else {
        setAvailableUpdate(null);
        Alert.alert(
          '已是最新版本',
          `当前版本 v${info.currentVersion} 已是最新版本。`
        );
      }
    } catch (err) {
      Alert.alert(
        '检查更新失败',
        err instanceof Error ? err.message : '网络连接异常，请稍后重试'
      );
    } finally {
      setCheckingAppUpdate(false);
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
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Theme Style Gallery */}
        <Text
          style={[
            styles.sectionHeading,
            { color: theme.textPrimary, fontFamily: theme.fontHeading },
          ]}
        >
          界面风格切换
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
                    {item.name}
                  </Text>
                  <Text style={[styles.themeSub, { color: theme.textSecondary }]}>
                    {item.subtitle}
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
          歌词与系统控制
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
                  开启桌面悬浮歌词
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
                    锁定悬浮窗（不遮挡其他应用操作）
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
                  前往系统悬浮窗权限设置
                </Text>
              </Pressable>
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
          播客语音转写与双语翻译配置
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
            AI 语音转写引擎（选填，用于将无原生字幕的英文/日语播客逐句转写为中英/中日双语）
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
                  label: '自定义兼容',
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
              保存播客与翻译设置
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
          MSCD 音源站点设置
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
            音源站点地址（自动解析站点 config.js）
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
                {syncingMscd ? '同步中' : '同步'}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            Meting 音频 / 歌词接口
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
            搜索接口（Netease API）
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
            首选音质
          </Text>
          <View style={styles.qualityRow}>
            {(
              [
                { br: 128, label: '128k' },
                { br: 192, label: '192k' },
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
                保存音源设置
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
                {testingMscd ? '测试中...' : '测试连通性'}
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
          音源插件管理（兼容洛雪 LX Music）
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
              placeholder="粘贴 .js 插件或 LX Music 洛雪音源 URL"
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
                {installing ? '导入中' : '导入'}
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
                本地导入 .js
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
                {updatingPlugins ? '检查更新中...' : '更新全部音源'}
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
                    v{plugin.version} · 优先级 {index + 1} ·{' '}
                    {record.isBuiltin ? '内置' : '扩展'}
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
          推荐与本地缓存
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
            Last.fm API Key（可选，用于增强相似曲目图谱）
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
                保存
              </Text>
            </Pressable>
          </View>

          <View style={styles.cacheRow}>
            <View>
              <Text style={[styles.cacheTitle, { color: theme.textPrimary }]}>
                离线音频缓存
              </Text>
              <Text style={[styles.cacheMeta, { color: theme.textSecondary }]}>
                已缓存 {cacheStats.count} 首 · 占用 {formatBytes(cacheStats.totalBytes)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={async () => {
                  await RecommendationRepo.clearAll();
                  setRecommendations([]);
                  Alert.alert('已重置', '每日推荐记录已清空。');
                }}
                style={[
                  styles.smallBtn,
                  { backgroundColor: theme.surfaceSoft, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.smallBtnText, { color: theme.textSecondary }]}>
                  重置推荐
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
                  清空缓存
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
          应用版本与更新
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
                  ? 'iOS IPA 构建 · GitHub 在线检查更新'
                  : 'Android APK 构建 · 支持 App 内直接下载与安装'}
              </Text>
            </View>
          </View>

          {availableUpdate?.hasUpdate ? (
            <View
              style={[
                styles.updatePanel,
                {
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.updateTitle, { color: theme.primary }]}>
                发现新版本 v{availableUpdate.latestVersion}
              </Text>
              <Text style={[styles.updateNotes, { color: theme.textSecondary }]}>
                {availableUpdate.releaseNotes}
              </Text>

              {downloadingUpdate && downloadProgress ? (
                <View style={{ gap: 6, marginTop: 4 }}>
                  <View
                    style={[
                      styles.updateProgressTrack,
                      { backgroundColor: theme.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.updateProgressFill,
                        {
                          width: `${Math.max(4, downloadProgress.percent)}%`,
                          backgroundColor: theme.primary,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.cacheMeta, { color: theme.textSecondary }]}>
                    {downloadProgress.usingMirror ? '高速镜像下载中' : '直连下载中'} ·{' '}
                    {downloadProgress.percent}%
                    {downloadProgress.totalBytes > 0
                      ? `（${formatBytes(downloadProgress.bytesWritten)} / ${formatBytes(
                          downloadProgress.totalBytes
                        )}）`
                      : downloadProgress.bytesWritten > 0
                        ? `（${formatBytes(downloadProgress.bytesWritten)}）`
                        : ''}
                  </Text>
                </View>
              ) : null}

              {updateError ? (
                <Text style={[styles.cacheMeta, { color: theme.danger }]}>
                  {updateError}
                </Text>
              ) : null}

              {Platform.OS === 'android' && availableUpdate.isDirectApk && isInAppApkInstallSupported() ? (
                <View style={styles.row}>
                  {downloadedApkUri ? (
                    <Pressable
                      onPress={() => void handleInstallDownloadedApk()}
                      style={[
                        styles.outlineBtn,
                        {
                          flex: 1,
                          backgroundColor: theme.primary,
                          borderColor: theme.primary,
                          borderRadius: theme.radiusPill,
                        },
                      ]}
                    >
                      <Text style={[styles.outlineBtnText, { color: theme.textOnPrimary }]}>
                        立即安装 v{availableUpdate.latestVersion}
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      disabled={downloadingUpdate}
                      onPress={() => void startInAppDownload(availableUpdate)}
                      style={[
                        styles.outlineBtn,
                        {
                          flex: 1,
                          backgroundColor: theme.primary,
                          borderColor: theme.primary,
                          borderRadius: theme.radiusPill,
                          opacity: downloadingUpdate ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.outlineBtnText, { color: theme.textOnPrimary }]}>
                        {downloadingUpdate
                          ? `下载中 ${downloadProgress?.percent ?? 0}%...`
                          : `App 内一键更新至 v${availableUpdate.latestVersion}`}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.row}>
            <Pressable
              disabled={checkingAppUpdate || downloadingUpdate}
              onPress={() => void handleCheckAppUpdate()}
              style={[
                styles.outlineBtn,
                {
                  flex: 1,
                  backgroundColor: theme.primary,
                  borderColor: theme.primary,
                  borderRadius: theme.radiusPill,
                  opacity: checkingAppUpdate || downloadingUpdate ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.outlineBtnText, { color: theme.textOnPrimary }]}>
                {checkingAppUpdate ? '检查中...' : '检查 App 更新'}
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
                  查看 IPA 构建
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
