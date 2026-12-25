import React from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { isInAppApkInstallSupported } from '@/services/updater/appUpdater';
import { formatBytes } from '@/theme/tokens';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { EndfieldTriStrip } from './EndfieldPrimitives';

/**
 * Full-theme adaptive in-app update dialog:
 * - Triggered silently once per calendar day on startup when a newer release exists
 * - Also reused by SettingsScreen manual check so no harsh native white Alert appears
 * - Supports in-modal APK download progress, background download, and native install
 */
export const AppUpdateModal: React.FC = () => {
  const theme = useTheme();
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);

  const visible = useAppStore((s) => s.updateModalVisible);
  const info = useAppStore((s) => s.availableUpdate);
  const downloading = useAppStore((s) => s.downloadingUpdate);
  const progress = useAppStore((s) => s.downloadProgress);
  const downloadedApkUri = useAppStore((s) => s.downloadedApkUri);
  const needsPermission = useAppStore((s) => s.updateInstallNeedsPermission);
  const errorText = useAppStore((s) => s.updateError);

  const closeModal = useAppStore((s) => s.closeUpdateModal);
  const ignoreVersion = useAppStore((s) => s.ignoreCurrentAvailableUpdate);
  const startDownload = useAppStore((s) => s.startInAppUpdateDownload);
  const installDownloaded = useAppStore((s) => s.installDownloadedUpdate);

  if (!visible || !info) return null;

  const canInAppInstall =
    Platform.OS === 'android' && info.isDirectApk && isInAppApkInstallSupported();
  const cardRadius = endfield ? 0 : theme.radiusCard;
  const btnRadius = endfield ? 0 : theme.radiusPill;

  const handlePrimaryUpdate = () => {
    if (canInAppInstall) {
      void startDownload();
    } else {
      void Linking.openURL(info.downloadUrl);
      closeModal();
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={closeModal}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeModal} />

        <View
          style={[
            styles.dialog,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.borderStrong,
              borderRadius: cardRadius,
            },
            getCardShadow(theme),
          ]}
        >
          {endfield ? <EndfieldTriStrip style={{ marginBottom: 4 }} /> : null}

          {/* Header */}
          <View style={styles.headerRow}>
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primary,
                  borderRadius: endfield ? 0 : 14,
                },
              ]}
            >
              <Ionicons
                name={info.hasUpdate ? 'arrow-up-circle-outline' : 'checkmark-circle-outline'}
                size={24}
                color={theme.primary}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.title,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
              >
                {info.hasUpdate ? t('update.foundTitle') : t('update.latestAlready')}
              </Text>
              <View style={styles.versionRow}>
                <View
                  style={[
                    styles.versionPill,
                    {
                      backgroundColor: theme.surfaceSoft,
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 999,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.versionText,
                      { color: theme.textSecondary, fontFamily: theme.fontMono },
                    ]}
                  >
                    v{info.currentVersion}
                  </Text>
                </View>
                {info.hasUpdate ? (
                  <>
                    <Ionicons name="arrow-forward" size={12} color={theme.textMuted} />
                    <View
                      style={[
                        styles.versionPill,
                        {
                          backgroundColor: theme.primarySoft,
                          borderColor: theme.primary,
                          borderRadius: endfield ? 0 : 999,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.versionText,
                          {
                            color: theme.primary,
                            fontFamily: theme.fontMono,
                            fontWeight: '800',
                          },
                        ]}
                      >
                        v{info.latestVersion}
                      </Text>
                    </View>
                  </>
                ) : null}
              </View>
            </View>

            <Pressable onPress={closeModal} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          {/* Release Notes Box */}
          <View
            style={[
              styles.notesBox,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                borderRadius: endfield ? 0 : Math.min(16, theme.radiusCard),
              },
            ]}
          >
            <ScrollView
              style={{ maxHeight: 165 }}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.notesText, { color: theme.textSecondary }]}>
                {info.releaseNotes}
              </Text>
            </ScrollView>
          </View>

          {/* In-Modal Progress Area */}
          {downloading && progress ? (
            <View style={styles.progressSection}>
              <View
                style={[
                  styles.progressTrack,
                  {
                    backgroundColor: theme.border,
                    borderRadius: endfield ? 0 : 999,
                  },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.max(4, progress.percent)}%`,
                      backgroundColor: theme.primary,
                      borderRadius: endfield ? 0 : 999,
                    },
                  ]}
                />
              </View>
              <View style={styles.progressMetaRow}>
                <Text style={[styles.progressMeta, { color: theme.textSecondary }]}>
                  {progress.usingMirror
                    ? t('update.usingMirror')
                    : t('update.directDownload')}
                </Text>
                <Text
                  style={[
                    styles.progressMeta,
                    { color: theme.primary, fontFamily: theme.fontMono, fontWeight: '700' },
                  ]}
                >
                  {progress.percent}%
                  {progress.totalBytes > 0
                    ? ` · ${formatBytes(progress.bytesWritten)} / ${formatBytes(
                        progress.totalBytes
                      )}`
                    : progress.bytesWritten > 0
                      ? ` · ${formatBytes(progress.bytesWritten)}`
                      : ''}
                </Text>
              </View>
            </View>
          ) : null}

          {needsPermission && downloadedApkUri ? (
            <View
              style={[
                styles.hintBanner,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primary,
                  borderRadius: endfield ? 0 : 12,
                },
              ]}
            >
              <Ionicons name="shield-checkmark-outline" size={16} color={theme.primary} />
              <Text style={[styles.hintText, { color: theme.textPrimary }]}>
                {t('update.readyPermHint')}
              </Text>
            </View>
          ) : null}

          {errorText ? (
            <View
              style={[
                styles.hintBanner,
                {
                  backgroundColor: theme.dangerSoft,
                  borderColor: theme.danger,
                  borderRadius: endfield ? 0 : 12,
                },
              ]}
            >
              <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
              <Text style={[styles.hintText, { color: theme.danger }]}>
                {errorText}
              </Text>
            </View>
          ) : null}

          {/* Action Buttons */}
          {!info.hasUpdate ? (
            <Pressable
              onPress={closeModal}
              style={[
                styles.primaryBtn,
                { backgroundColor: theme.primary, borderRadius: btnRadius },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: theme.textOnPrimary }]}>
                {t('update.gotIt')}
              </Text>
            </Pressable>
          ) : downloading ? (
            <Pressable
              onPress={closeModal}
              style={[
                styles.secondaryFullBtn,
                {
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  borderRadius: btnRadius,
                },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>
                {t('update.bgDownloadKeepListening')}
              </Text>
            </Pressable>
          ) : downloadedApkUri ? (
            <View style={{ gap: 8 }}>
              <Pressable
                onPress={() => void installDownloaded()}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.primary, borderRadius: btnRadius },
                ]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.textOnPrimary }]}>
                  {t('update.installNowVer', { ver: info.latestVersion })}
                </Text>
              </Pressable>
              <Pressable
                onPress={closeModal}
                style={[
                  styles.secondaryFullBtn,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    borderRadius: btnRadius,
                  },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                  {t('update.installLater')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <Pressable
                onPress={handlePrimaryUpdate}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.primary, borderRadius: btnRadius },
                ]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.textOnPrimary }]}>
                  {errorText
                    ? t('update.retryDownload')
                    : canInAppInstall
                      ? t('update.updateNowVer', { ver: info.latestVersion })
                      : t('update.openDownloadVer', { ver: info.latestVersion })}
                </Text>
              </Pressable>

              <View style={styles.secondaryRow}>
                <Pressable
                  onPress={closeModal}
                  style={[
                    styles.secondaryHalfBtn,
                    {
                      backgroundColor: theme.surfaceSoft,
                      borderColor: theme.border,
                      borderRadius: btnRadius,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>
                    {t('update.later')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={ignoreVersion}
                  style={[
                    styles.secondaryHalfBtn,
                    {
                      backgroundColor: theme.surfaceSoft,
                      borderColor: theme.border,
                      borderRadius: btnRadius,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                    {t('update.ignore')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 11, 16, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  versionPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  versionText: {
    fontSize: 11.5,
  },
  closeBtn: {
    padding: 4,
    alignSelf: 'flex-start',
  },
  notesBox: {
    borderWidth: 1,
    padding: 12,
  },
  notesText: {
    fontSize: 12.5,
    lineHeight: 19,
  },
  progressSection: {
    gap: 6,
  },
  progressTrack: {
    height: 7,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressMeta: {
    fontSize: 11.5,
  },
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    padding: 10,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  primaryBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryHalfBtn: {
    flex: 1,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryFullBtn: {
    paddingVertical: 10.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
