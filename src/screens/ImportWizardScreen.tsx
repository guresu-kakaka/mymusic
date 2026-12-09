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
import { useAppStore } from '@/store/useAppStore';
import { fetchExternalPlaylist, RawImportTrack } from '@/services/importer/urlParser';
import { parseBatchPlaylistText, TextLineOrder } from '@/services/importer/textParser';
import { importAndMatchPlaylist } from '@/services/importer/importService';
import { AKColors, AKFonts, AKSpacing } from '@/theme/tokens';
import {
  GridBackdrop,
  HazardBar,
  SectionHeader,
  TacticalBadge,
  TacticalButton,
} from '@/theme/ArknightsComponents';
import { MascotView } from '@/mascot/MascotView';

type ImportMode = 'url' | 'text';

export const ImportWizardScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const mascot = useAppStore((s) => s.mascot);
  const triggerMascot = useAppStore((s) => s.triggerMascot);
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
    triggerMascot('import_parse');

    try {
      const meta = await fetchExternalPlaylist(urlInput, platformHint);
      if (meta.blockedByPlatform) {
        setNotice(meta.blockReason ?? '链接读取受限，请切换文本批量导入。');
        triggerMascot('need_user_input', meta.blockReason);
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
      triggerMascot(
        'search_done',
        `PRTS // 已解析「${meta.name}」，共 ${meta.tracks.length} 首曲目。`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '链接解析失败';
      setNotice(msg);
      triggerMascot('source_error', `PRTS // ${msg}`);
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
    triggerMascot('search_done', `PRTS // 文本解析完成，共 ${parsed.length} 首待匹配曲目。`);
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
    triggerMascot(previewTracks.length > 60 ? 'import_swamped' : 'import_matching');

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
          if (done > 0 && done % 8 === 0) {
            triggerMascot(
              total > 60 ? 'import_swamped' : 'import_matching',
              `PRTS // 跨源匹配进度 ${done} / ${total}`
            );
          }
        },
      });

      triggerMascot(
        'import_done',
        `PRTS // 导入完成！成功匹配 ${result.matchedCount} / ${result.totalCount} 首。`
      );
      await refreshLibrary();
      navigation.replace('PlaylistDetail', { playlistId: result.playlist.id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入匹配失败';
      Alert.alert('导入失败', msg);
      triggerMascot('source_error', `PRTS // ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const progressRatio =
    progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;

  return (
    <View style={styles.root}>
      <GridBackdrop />
      <ScrollView contentContainerStyle={styles.content}>
        <SectionHeader
          code="歌单导入"
          title="QQ / 酷狗歌单导入向导"
        />

        <View style={styles.mascotRow}>
          <MascotView
            sprite={mascot.sprite}
            dialogue={mascot.dialogue}
            height={130}
            motionEnabled
            showBubble
          />
        </View>

        {/* Mode Switch */}
        <View style={styles.modeRow}>
          <Pressable
            onPress={() => setMode('url')}
            style={[styles.modeTab, mode === 'url' && styles.modeTabActive]}
          >
            <Text style={[styles.modeText, mode === 'url' && styles.modeTextActive]}>
              链接 / ID 解析
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('text')}
            style={[styles.modeTab, mode === 'text' && styles.modeTabActive]}
          >
            <Text style={[styles.modeText, mode === 'text' && styles.modeTextActive]}>
              文本批量导入
            </Text>
          </Pressable>
        </View>

        {/* Platform Hint Selector */}
        <View style={styles.platformRow}>
          <Text style={styles.label}>来源平台：</Text>
          <Pressable
            onPress={() => setPlatformHint('qq')}
            style={[styles.chip, platformHint === 'qq' && styles.chipActive]}
          >
            <Text style={styles.chipText}>QQ 音乐</Text>
          </Pressable>
          <Pressable
            onPress={() => setPlatformHint('kugou')}
            style={[styles.chip, platformHint === 'kugou' && styles.chipActive]}
          >
            <Text style={styles.chipText}>酷狗音乐</Text>
          </Pressable>
        </View>

        {notice ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        {mode === 'url' ? (
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>粘贴 QQ 音乐 / 酷狗公开歌单链接或 ID</Text>
            <TextInput
              style={styles.input}
              value={urlInput}
              onChangeText={setUrlInput}
              placeholder="例如：https://y.qq.com/n/ryqq/playlist/1234567890"
              placeholderTextColor={AKColors.textMuted}
              multiline
            />
            <TacticalButton
              label={busy ? '解析中...' : '解析歌单元数据'}
              variant="accent"
              disabled={busy}
              onPress={() => void handleParseUrl()}
            />
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.textHeader}>
              <Text style={styles.fieldLabel}>粘贴曲目列表 / CSV / M3U / JSON</Text>
              <Pressable onPress={() => void handlePickTextFile()}>
                <Text style={styles.linkText}>选择本地文件</Text>
              </Pressable>
            </View>
            <View style={styles.orderRow}>
              <Pressable
                onPress={() => setLineOrder('title-artist')}
                style={[styles.chip, lineOrder === 'title-artist' && styles.chipActive]}
              >
                <Text style={styles.chipText}>歌名 - 歌手</Text>
              </Pressable>
              <Pressable
                onPress={() => setLineOrder('artist-title')}
                style={[styles.chip, lineOrder === 'artist-title' && styles.chipActive]}
              >
                <Text style={styles.chipText}>歌手 - 歌名</Text>
              </Pressable>
            </View>
            <TextInput
              style={[styles.input, { minHeight: 130, textAlignVertical: 'top' }]}
              value={textInput}
              onChangeText={setTextInput}
              placeholder={'晴天 - 周杰伦\n夜曲 - 周杰伦\n起风了 - 买辣椒也用券'}
              placeholderTextColor={AKColors.textMuted}
              multiline
            />
            <TacticalButton
              label="解析文本列表"
              variant="accent"
              onPress={handleParseText}
            />
          </View>
        )}

        {/* Preview & Start Matching */}
        {previewTracks.length > 0 ? (
          <View style={styles.card}>
            <View style={styles.previewHeader}>
              <Text style={styles.fieldLabel}>导入预览</Text>
              <TacticalBadge label={`${previewTracks.length} TRACKS`} tone="yellow" />
            </View>

            <TextInput
              style={styles.input}
              value={playlistName}
              onChangeText={setPlaylistName}
              placeholder="歌单名称"
              placeholderTextColor={AKColors.textMuted}
            />

            {previewTracks.slice(0, 6).map((t, i) => (
              <Text key={`${t.title}_${i}`} style={styles.previewLine} numberOfLines={1}>
                {String(i + 1).padStart(2, '0')} · {t.title} — {t.artist}
              </Text>
            ))}
            {previewTracks.length > 6 ? (
              <Text style={styles.previewMore}>
                ... 另有 {previewTracks.length - 6} 首曲目
              </Text>
            ) : null}

            {busy && progress.total > 0 ? (
              <View style={{ gap: 6, marginVertical: 8 }}>
                <Text style={styles.progressText}>
                  MATCHING // {progress.done} / {progress.total} (
                  {Math.round(progressRatio * 100)}%)
                </Text>
                <View style={styles.progressBg}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${progressRatio * 100}%` },
                    ]}
                  />
                </View>
              </View>
            ) : null}

            <HazardBar height={4} color={AKColors.yellow} style={{ marginVertical: 8 }} />

            <TacticalButton
              label={busy ? '跨源匹配中...' : '开始跨源匹配并写入本地歌单'}
              variant="primary"
              disabled={busy}
              onPress={() => void handleStartMatching()}
            />
          </View>
        ) : null}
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
    paddingBottom: 90,
    gap: 12,
  },
  mascotRow: {
    alignItems: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: AKColors.border,
    backgroundColor: AKColors.bgPanel,
    alignItems: 'center',
  },
  modeTabActive: {
    borderColor: AKColors.cyan,
    backgroundColor: AKColors.cyanDim,
  },
  modeText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
    fontWeight: '700',
  },
  modeTextActive: {
    color: AKColors.cyanBright,
  },
  platformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    color: AKColors.textSecondary,
    fontSize: 12,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: AKColors.border,
    backgroundColor: AKColors.bgPanel,
  },
  chipActive: {
    borderColor: AKColors.yellow,
    backgroundColor: AKColors.yellowDim,
  },
  chipText: {
    color: AKColors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  noticeBox: {
    backgroundColor: AKColors.dangerDim,
    borderWidth: 1,
    borderColor: AKColors.danger,
    padding: 10,
  },
  noticeText: {
    color: AKColors.danger,
    fontSize: 12,
    lineHeight: 18,
  },
  card: {
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    padding: 14,
    gap: 10,
  },
  textHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  fieldLabel: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.cyanBright,
    fontWeight: '700',
  },
  linkText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.yellow,
  },
  orderRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    backgroundColor: AKColors.bgDeep,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    color: AKColors.textPrimary,
    padding: 10,
    fontSize: 13,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLine: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
  },
  previewMore: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textMuted,
  },
  progressText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.yellow,
  },
  progressBg: {
    height: 6,
    backgroundColor: AKColors.bgElevated,
  },
  progressFill: {
    height: 6,
    backgroundColor: AKColors.yellow,
  },
});
