import React, { useContext, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import {
  ExternalImportPlatform,
  fetchExternalPlaylist,
  parsePlaylistReference,
  RawImportTrack,
} from '@/services/importer/urlParser';
import { parseBatchPlaylistText, TextLineOrder } from '@/services/importer/textParser';
import { importAndMatchPlaylist } from '@/services/importer/importService';
import { StaticSegmented } from '@/components/StaticTabs';
import { PlaylistOriginPlatform } from '@/types';
import { getCardShadow, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';

type ImportMode = 'url' | 'text';

const PLATFORM_OPTIONS: Array<{
  id: ExternalImportPlatform;
  label: string;
  placeholder: string;
  hint: string;
}> = [
  {
    id: 'netease',
    label: '网易云音乐',
    placeholder: '粘贴网易云歌单/专辑链接、163cn.tv 短链或纯数字 ID',
    hint: '支持网易云公开歌单、专辑链接、分享口令与 163cn.tv 短链（自动补全长歌单全部曲目）',
  },
  {
    id: 'apple',
    label: 'Apple Music',
    placeholder: '例如：https://music.apple.com/cn/playlist/.../pl.xxx',
    hint: '支持 Apple Music 公开歌单（pl.xxx / pl.u-xxx）、专辑与单曲分享链接',
  },
  {
    id: 'qq',
    label: 'QQ 音乐',
    placeholder: '例如：https://y.qq.com/n/ryqq/playlist/...',
    hint: '支持 QQ 音乐桌面/移动端分享链接、短链或歌单 ID',
  },
  {
    id: 'kugou',
    label: '酷狗音乐',
    placeholder: '例如：https://www.kugou.com/yy/special/single/...',
    hint: '支持酷狗歌单链接、gcid 或歌单数字 ID',
  },
];

export interface ImportWizardScreenProps {
  onImported?: (playlistId: string) => void;
}

export const ImportWizardScreen: React.FC<ImportWizardScreenProps> = ({
  onImported,
}) => {
  const navigation = useContext(NavigationContext) as any;
  const theme = useTheme();
  const { t } = useI18n();
  const cardShadow = getCardShadow(theme);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);

  const [mode, setMode] = useState<ImportMode>('url');
  const [platformHint, setPlatformHint] = useState<ExternalImportPlatform>('netease');
  const [urlInput, setUrlInput] = useState('');
  const [playlistName, setPlaylistName] = useState('');
  const [textInput, setTextInput] = useState('');
  const [lineOrder, setLineOrder] = useState<TextLineOrder>('title-artist');

  const [previewTracks, setPreviewTracks] = useState<RawImportTrack[]>([]);
  const [originMeta, setOriginMeta] = useState<{
    platform: PlaylistOriginPlatform;
    originId?: string;
    originUrl?: string;
    coverUrl?: string;
    description?: string;
  }>({ platform: 'local' });

  const handleUrlInputChange = (val: string) => {
    setUrlInput(val);
    // Auto-detect platform as soon as a recognizable link/ID is pasted
    const detected = parsePlaylistReference(val);
    if (detected && !/^\d{5,15}$/.test(val.trim())) {
      setPlatformHint(detected.platform);
    }
  };

  const activePlatformMeta =
    PLATFORM_OPTIONS.find((p) => p.id === platformHint) ?? PLATFORM_OPTIONS[0];

  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });

  const handleParseUrl = async () => {
    if (!urlInput.trim()) return;
    setBusy(true);
    setNotice(null);

    try {
      const meta = await fetchExternalPlaylist(urlInput, platformHint);
      if (meta.blockedByPlatform) {
        setNotice(meta.blockReason ?? '链接读取受限，请检查链接或切换文本批量导入。');
        return;
      }
      setPlaylistName(meta.name);
      setPreviewTracks(meta.tracks);
      setOriginMeta({
        platform: meta.platform,
        originId: meta.originId,
        originUrl: meta.originUrl,
        coverUrl: meta.coverUrl,
        description: meta.description,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '链接解析失败';
      setNotice(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleParseText = () => {
    const parsed = parseBatchPlaylistText(textInput, lineOrder);
    if (parsed.length === 0) {
      Alert.alert('未识别到曲目', '请每行输入「歌名 - 歌手」或粘贴 M3U/CSV/JSON 内容。');
      return;
    }
    setPreviewTracks(parsed);
    if (!playlistName.trim()) {
      setPlaylistName(`批量导入歌单 (${parsed.length}首)`);
    }
    setOriginMeta({ platform: platformHint });
  };

  const handlePickTextFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/*', 'application/json'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const content = await FileSystem.readAsStringAsync(result.assets[0].uri);
      setTextInput(content);
      const parsed = parseBatchPlaylistText(content, lineOrder);
      setPreviewTracks(parsed);
      setPlaylistName(result.assets[0].name.replace(/\.[^.]+$/, ''));
    } catch {
      Alert.alert('读取文件失败', '请确认所选文件为 UTF-8 编码文本。');
    }
  };

  const handleStartMatching = async () => {
    if (previewTracks.length === 0) return;
    setBusy(true);
    setProgress({ done: 0, total: previewTracks.length });

    try {
      const result = await importAndMatchPlaylist({
        name: playlistName || '导入歌单',
        description: originMeta.description,
        coverUrl: originMeta.coverUrl,
        originPlatform: originMeta.platform,
        originId: originMeta.originId,
        originUrl: originMeta.originUrl,
        rawTracks: previewTracks,
        onProgress: (done, total) => {
          setProgress({ done, total });
        },
      });
      await refreshLibrary();
      if (onImported) {
        onImported(result.playlist.id);
      } else if (navigation?.replace) {
        navigation.replace('PlaylistDetail', { playlistId: result.playlist.id });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入匹配失败';
      Alert.alert('导入失败', msg);
    } finally {
      setBusy(false);
    }
  };

  const progressRatio =
    progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Mode Switcher */}
        <StaticSegmented<ImportMode>
          options={[
            { id: 'url', label: t('import.tabUrl') },
            { id: 'text', label: t('import.tabText') },
          ]}
          activeId={mode}
          onChange={setMode}
          theme={theme}
          height={42}
        />

        {/* Source Platform Hint */}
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
          <View style={styles.platformHeader}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              {t('import.platformLabel')}
            </Text>
            <View style={styles.platformChips}>
              {PLATFORM_OPTIONS.map((p) => {
                const active = platformHint === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPlatformHint(p.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.primarySoft
                          : theme.surfaceSoft,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.primary : theme.textSecondary },
                      ]}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {notice ? (
            <View
              style={[
                styles.noticeBox,
                {
                  backgroundColor: theme.coralSoft,
                  borderColor: theme.coral,
                },
              ]}
            >
              <Ionicons name="alert-circle-outline" size={16} color={theme.coral} />
              <Text style={[styles.noticeText, { color: theme.textPrimary }]}>
                {notice}
              </Text>
            </View>
          ) : null}

          {mode === 'url' ? (
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                {t('import.urlInputLabel')}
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
                value={urlInput}
                onChangeText={handleUrlInputChange}
                placeholder={activePlatformMeta.placeholder}
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Text style={[styles.platformHintText, { color: theme.textMuted }]}>
                {activePlatformMeta.hint}
              </Text>
              <Pressable
                disabled={busy}
                onPress={() => void handleParseUrl()}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: theme.primary,
                    borderRadius: theme.radiusPill,
                    opacity: busy ? 0.55 : 1,
                  },
                ]}
              >
                <Text style={[styles.actionBtnText, { color: theme.textOnPrimary }]}>
                  {busy ? t('import.parsing') : t('import.parseBtn')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <View style={styles.orderRow}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  {t('import.textFormat')}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(
                    [
                      { id: 'title-artist', label: t('import.titleArtist') },
                      { id: 'artist-title', label: t('import.artistTitle') },
                    ] as const
                  ).map((o) => {
                    const active = lineOrder === o.id;
                    return (
                      <Pressable
                        key={o.id}
                        onPress={() => setLineOrder(o.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? theme.primarySoft
                              : theme.surfaceSoft,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: active ? theme.primary : theme.textSecondary,
                            },
                          ]}
                        >
                          {o.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <TextInput
                style={[
                  styles.input,
                  styles.multiline,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
                value={textInput}
                onChangeText={setTextInput}
                placeholder={'晴天 - 周杰伦\n夜曲 - 周杰伦\n也支持粘贴 M3U / CSV / JSON'}
                placeholderTextColor={theme.textMuted}
                multiline
                textAlignVertical="top"
              />

              <View style={styles.btnPair}>
                <Pressable
                  onPress={() => void handlePickTextFile()}
                  style={[
                    styles.outlineBtn,
                    {
                      backgroundColor: theme.surfaceSoft,
                      borderColor: theme.border,
                      borderRadius: theme.radiusPill,
                    },
                  ]}
                >
                  <Text style={[styles.outlineBtnText, { color: theme.textPrimary }]}>
                    {t('import.pickFile')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleParseText}
                  style={[
                    styles.actionBtn,
                    {
                      flex: 1,
                      backgroundColor: theme.primary,
                      borderRadius: theme.radiusPill,
                    },
                  ]}
                >
                  <Text
                    style={[styles.actionBtnText, { color: theme.textOnPrimary }]}
                  >
                    {t('import.parseTextBtn')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>

        {/* Preview & Cross-Source Matching */}
        {previewTracks.length > 0 ? (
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
            <Text
              style={[
                styles.sectionTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              {t('import.parsedCount', { count: previewTracks.length })}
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
              value={playlistName}
              onChangeText={setPlaylistName}
              placeholder={t('import.playlistNamePh')}
              placeholderTextColor={theme.textMuted}
            />

            {busy && progress.total > 0 ? (
              <View style={styles.progressBox}>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: theme.surfaceSoft },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${progressRatio * 100}%`,
                        backgroundColor: theme.primary,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                  {t('import.matchingProgress', {
                    done: progress.done,
                    total: progress.total,
                  })}
                </Text>
              </View>
            ) : null}

            <View style={styles.previewList}>
              {previewTracks.slice(0, 8).map((t, i) => (
                <View
                  key={`${t.title}_${i}`}
                  style={[
                    styles.previewRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Text
                    style={[styles.previewTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {i + 1}. {t.title}
                  </Text>
                  <Text
                    style={[styles.previewArtist, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {t.artist}
                  </Text>
                </View>
              ))}
              {previewTracks.length > 8 ? (
                <Text style={[styles.moreHint, { color: theme.textMuted }]}>
                  {t('import.moreTracksHint', { count: previewTracks.length - 8 })}
                </Text>
              ) : null}
            </View>

            <Pressable
              disabled={busy}
              onPress={() => void handleStartMatching()}
              style={{ opacity: busy ? 0.55 : 1 }}
            >
              <LinearGradient
                colors={theme.primaryGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.actionBtn, { borderRadius: theme.radiusPill }]}
              >
                <Text style={[styles.actionBtnText, { color: theme.textOnPrimary }]}>
                  {busy ? t('import.matchingBusy') : t('import.startMatchBtn')}
                </Text>
              </LinearGradient>
            </Pressable>
          </View>
        ) : null}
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
    paddingBottom: 28,
    gap: 14,
  },
  modeWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 18,
    borderWidth: 1,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: 'center',
  },
  modeText: {
    fontSize: 13.5,
  },
  card: {
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  platformHeader: {
    gap: 8,
  },
  platformChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  platformHintText: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  fieldGroup: {
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
  },
  multiline: {
    minHeight: 130,
  },
  btnPair: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  outlineBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  progressBox: {
    gap: 6,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
  },
  previewList: {
    gap: 4,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  previewTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  previewArtist: {
    fontSize: 12,
    maxWidth: '40%',
  },
  moreHint: {
    fontSize: 11.5,
    marginTop: 4,
    textAlign: 'center',
  },
});
