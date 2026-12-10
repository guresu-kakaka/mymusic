import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { fetchExternalPlaylist, RawImportTrack } from '@/services/importer/urlParser';
import { parseBatchPlaylistText, TextLineOrder } from '@/services/importer/textParser';
import { importAndMatchPlaylist } from '@/services/importer/importService';
import { getCardShadow, useTheme } from '@/theme/themes';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';

type ImportMode = 'url' | 'text';

export const ImportWizardScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);

  const [mode, setMode] = useState<ImportMode>('url');
  const [platformHint, setPlatformHint] = useState<'qq' | 'kugou'>('qq');
  const [urlInput, setUrlInput] = useState('');
  const [playlistName, setPlaylistName] = useState('');
  const [textInput, setTextInput] = useState('');
  const [lineOrder, setLineOrder] = useState<TextLineOrder>('title-artist');

  const [previewTracks, setPreviewTracks] = useState<RawImportTrack[]>([]);
  const [originMeta, setOriginMeta] = useState<{
    platform: 'local' | 'qq' | 'kugou';
    originId?: string;
    originUrl?: string;
    coverUrl?: string;
    description?: string;
  }>({ platform: 'local' });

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
        setNotice(meta.blockReason ?? '链接读取受限，请切换文本批量导入。');
        setMode('text');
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
      navigation.replace('PlaylistDetail', { playlistId: result.playlist.id });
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
        <View
          style={[
            styles.modeWrap,
            {
              backgroundColor: theme.surfaceSoft,
              borderColor: theme.border,
            },
          ]}
        >
          <Pressable
            onPress={() => setMode('url')}
            style={[
              styles.modeTab,
              mode === 'url' && { backgroundColor: theme.surface },
              mode === 'url' && cardShadow,
            ]}
          >
            <Text
              style={[
                styles.modeText,
                {
                  color: mode === 'url' ? theme.primary : theme.textSecondary,
                  fontWeight: mode === 'url' ? '800' : '600',
                },
              ]}
            >
              链接 / ID 解析
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('text')}
            style={[
              styles.modeTab,
              mode === 'text' && { backgroundColor: theme.surface },
              mode === 'text' && cardShadow,
            ]}
          >
            <Text
              style={[
                styles.modeText,
                {
                  color: mode === 'text' ? theme.primary : theme.textSecondary,
                  fontWeight: mode === 'text' ? '800' : '600',
                },
              ]}
            >
              文本批量导入
            </Text>
          </Pressable>
        </View>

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
          <View style={styles.platformRow}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              来源平台
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { id: 'qq', label: 'QQ 音乐' },
                  { id: 'kugou', label: '酷狗音乐' },
                ] as const
              ).map((p) => {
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
                粘贴歌单分享链接或歌单 ID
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
                onChangeText={setUrlInput}
                placeholder="例如：https://y.qq.com/n/ryqq/playlist/..."
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
              />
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
                  {busy ? '正在解析...' : '解析歌单曲目'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <View style={styles.orderRow}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  文本格式
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(
                    [
                      { id: 'title-artist', label: '歌名 - 歌手' },
                      { id: 'artist-title', label: '歌手 - 歌名' },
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
                    选择文本文件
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
                    识别曲目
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
              已识别 {previewTracks.length} 首曲目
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
              placeholder="歌单名称"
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
                  正在跨源匹配 {progress.done} / {progress.total}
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
                  …… 还有 {previewTracks.length - 8} 首曲目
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
                  {busy ? '正在匹配并导入...' : '开始跨源匹配并导入歌单'}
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
  platformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
