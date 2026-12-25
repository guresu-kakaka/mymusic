import React, { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { TrackMeta } from '@/types';

export type RecommendHeroKind = 'for_you' | 'daily30' | 'artist_drift' | 'new_releases';

interface RecommendHeroSectionProps {
  poolTracks: TrackMeta[];
  onOpenHero: (kind: RecommendHeroKind) => void;
  onPlayTrack: (track: TrackMeta, queue: TrackMeta[]) => void;
  onRefreshSeed?: () => void;
  onLockParentPager?: (locked: boolean) => void;
}

/**
 * Recommendation Hero Shelf (Image 4 / 图四):
 * - Top horizontal swipeable hero cards: For You / Daily 30 / 歌手漫游 / 新歌推荐
 * - Below: "听「XXX」的也在听 ▶" 3-row grouped horizontal track shelf
 */
export const RecommendHeroSection: React.FC<RecommendHeroSectionProps> = ({
  poolTracks,
  onOpenHero,
  onPlayTrack,
  onRefreshSeed,
  onLockParentPager,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);
  const cardShadow = getCardShadow(theme);
  const { width: screenWidth } = useWindowDimensions();

  const heroCardWidth = Math.round(Math.min(182, (screenWidth - 42) * 0.48));
  const groupColWidth = Math.round(screenWidth - 46);

  const heroItems = useMemo(() => {
    const t0 = poolTracks[0];
    const t1 = poolTracks[1] ?? t0;
    const t2 = poolTracks[2] ?? t1;
    const t3 = poolTracks[3] ?? t2;

    return [
      {
        kind: 'for_you' as RecommendHeroKind,
        title: 'For You',
        badge: t('home.guessYouLike'),
        subtitle: t('home.forYouSubtitle'),
        caption: t0 ? `${t0.title} - ${t0.artist}` : t('home.forYouCaptionFallback'),
        coverUrl: t0?.coverUrl,
        gradient: (theme.isDark
          ? ['#2A2538', '#171520']
          : ['#EAE4FA', '#D6CBFA']) as [string, string],
      },
      {
        kind: 'daily30' as RecommendHeroKind,
        title: 'Daily 30',
        badge: t('home.daily30Short'),
        subtitle: t('home.daily30CardSub'),
        caption: t1 ? `${t1.title} - ${t1.artist}` : t('home.daily30CaptionFallback'),
        coverUrl: t1?.coverUrl,
        gradient: (theme.isDark
          ? ['#2E241C', '#161310']
          : ['#F6EBD8', '#E8D5B4']) as [string, string],
      },
      {
        kind: 'artist_drift' as RecommendHeroKind,
        title: t('home.artistDriftTitle'),
        badge: t('home.artistDriftShort'),
        subtitle: t('home.artistDriftCardSub'),
        caption: t2 ? `${t2.artist}` : t('home.artistDriftCaptionFallback'),
        coverUrl: t2?.coverUrl,
        gradient: (theme.isDark
          ? ['#1B2B2D', '#10181A']
          : ['#DFF2F0', '#C4E6E2']) as [string, string],
      },
      {
        kind: 'new_releases' as RecommendHeroKind,
        title: t('home.newReleasesTitle'),
        badge: t('home.newReleasesShort'),
        subtitle: t('home.newReleasesCardSub'),
        caption: t3 ? `${t3.title} - ${t3.artist}` : t('home.newReleasesCaptionFallback'),
        coverUrl: t3?.coverUrl,
        gradient: (theme.isDark
          ? ['#2E1E24', '#171114']
          : ['#FAE2E8', '#F2C9D4']) as [string, string],
      },
    ];
  }, [poolTracks, theme.isDark, t]);

  // Group into columns of 3 tracks for the "听「XXX」的也在听" shelf
  const groupedColumns = useMemo(() => {
    const slice = poolTracks.slice(0, 9);
    const cols: TrackMeta[][] = [];
    for (let i = 0; i < slice.length; i += 3) {
      cols.push(slice.slice(i, i + 3));
    }
    return cols;
  }, [poolTracks]);

  const seedAnchorTitle = poolTracks[0]?.title || t('home.todayPicks');

  return (
    <View style={styles.container}>
      {/* Horizontal Swipeable Hero Cards (For You / Daily 30 / 歌手漫游 / 新歌推荐) */}
      <GHScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.heroRow}
        onTouchStart={() => onLockParentPager?.(true)}
        onScrollBeginDrag={() => onLockParentPager?.(true)}
        onScrollEndDrag={() => onLockParentPager?.(false)}
        onMomentumScrollEnd={() => onLockParentPager?.(false)}
        onTouchCancel={() => onLockParentPager?.(false)}
      >
        {heroItems.map((item) => (
          <Pressable
            key={item.kind}
            onPress={() => onOpenHero(item.kind)}
            style={[
              styles.heroCard,
              {
                width: heroCardWidth,
                borderRadius: endfield ? 0 : Math.min(20, theme.radiusCard),
                borderColor: theme.border,
              },
              cardShadow,
            ]}
          >
            {item.coverUrl ? (
              <Image
                source={{ uri: item.coverUrl }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : (
              <LinearGradient
                colors={item.gradient}
                style={StyleSheet.absoluteFill}
              />
            )}

            {/* Top & bottom readability scrim */}
            <LinearGradient
              colors={[
                'rgba(12, 13, 18, 0.68)',
                'rgba(12, 13, 18, 0.16)',
                'rgba(12, 13, 18, 0.78)',
              ]}
              locations={[0, 0.45, 1]}
              style={StyleSheet.absoluteFill}
            />

            <View style={styles.heroTop}>
              <View style={styles.heroTitleRow}>
                <Text
                  style={[
                    styles.heroTitle,
                    { fontFamily: theme.fontHeading },
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>{item.badge}</Text>
                </View>
              </View>
              <Text style={styles.heroSub} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>

            <View style={styles.heroBottom}>
              <Text style={styles.heroCaption} numberOfLines={1}>
                {item.caption}
              </Text>
              <View style={styles.heroPlayCircle}>
                <Ionicons name="play" size={14} color="#14151A" style={{ marginLeft: 1.5 }} />
              </View>
            </View>
          </Pressable>
        ))}
      </GHScrollView>

      {/* "听「XXX」的也在听 ▶" 3-Row Grouped Horizontal Shelf */}
      {groupedColumns.length > 0 ? (
        <View style={styles.groupSection}>
          <View style={styles.groupHeader}>
            <Pressable
              style={styles.groupTitleTouch}
              onPress={() => onPlayTrack(poolTracks[0], poolTracks)}
            >
              <Text
                style={[
                  styles.groupTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={1}
              >
                {t('home.alsoListening', { title: seedAnchorTitle })}
              </Text>
              <Ionicons name="play" size={14} color={theme.primary} />
            </Pressable>

            {onRefreshSeed ? (
              <Pressable onPress={onRefreshSeed} hitSlop={10}>
                <Ionicons name="refresh" size={17} color={theme.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          <GHScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.groupRow}
            onTouchStart={() => onLockParentPager?.(true)}
            onScrollBeginDrag={() => onLockParentPager?.(true)}
            onScrollEndDrag={() => onLockParentPager?.(false)}
            onMomentumScrollEnd={() => onLockParentPager?.(false)}
            onTouchCancel={() => onLockParentPager?.(false)}
          >
            {groupedColumns.map((col, colIdx) => (
              <View
                key={`grp_col_${colIdx}`}
                style={[
                  styles.groupCol,
                  {
                    width: groupColWidth,
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : Math.min(18, theme.radiusCard),
                  },
                ]}
              >
                {col.map((t, rowIdx) => (
                  <Pressable
                    key={`grp_${colIdx}_${t.pluginId}_${t.id}_${rowIdx}`}
                    onPress={() => onPlayTrack(t, poolTracks)}
                    style={[
                      styles.groupTrackRow,
                      rowIdx > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: theme.border,
                      },
                    ]}
                  >
                    {t.coverUrl ? (
                      <Image
                        source={{ uri: t.coverUrl }}
                        style={[
                          styles.groupCover,
                          { borderRadius: endfield ? 0 : 10 },
                        ]}
                        contentFit="cover"
                      />
                    ) : (
                      <View
                        style={[
                          styles.groupCover,
                          {
                            backgroundColor: theme.surfaceSoft,
                            borderRadius: endfield ? 0 : 10,
                          },
                        ]}
                      >
                        <Ionicons name="musical-note" size={16} color={theme.primary} />
                      </View>
                    )}

                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.groupTrackTitle, { color: theme.textPrimary }]}
                        numberOfLines={1}
                      >
                        {t.title}
                      </Text>
                      <Text
                        style={[styles.groupTrackArtist, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {t.artist}
                      </Text>
                    </View>

                    <Ionicons
                      name="play-outline"
                      size={18}
                      color={theme.textMuted}
                    />
                  </Pressable>
                ))}
              </View>
            ))}
          </GHScrollView>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
    gap: 14,
  },
  heroRow: {
    gap: 10,
    paddingRight: 16,
  },
  heroCard: {
    height: 196,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'space-between',
    padding: 12,
  },
  heroTop: {
    gap: 4,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  heroBadge: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  heroBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  heroSub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11.5,
    fontWeight: '600',
  },
  heroBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroCaption: {
    flex: 1,
    color: 'rgba(255,255,255,0.92)',
    fontSize: 11.5,
    fontWeight: '600',
  },
  heroPlayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupSection: {
    gap: 8,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  groupTitleTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 10,
  },
  groupTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  groupRow: {
    gap: 10,
    paddingRight: 16,
  },
  groupCol: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  groupTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  groupCover: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  groupTrackTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  groupTrackArtist: {
    fontSize: 11.5,
    marginTop: 2,
  },
});
