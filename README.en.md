[简体中文](./README.md) | **English**

# OnkyoUnit01 (音響再生装置 〇一) — Multi-Source Cross-Platform Music & Podcast Terminal

A **local-first, standalone cross-platform (Android / iOS / HarmonyOS NEXT) music and podcast player** built with **React Native + Expo Development Build (Prebuild)** and **native HarmonyOS NEXT ArkTS**.

---

## Key Features

1. **Multi-Source Free Music Aggregation + Custom JS / LX Music Plugins**
   - Built-in music sources out of the box: **MSCD**, **Jamendo CC**, and **Internet Archive Audio**, plus pre-configured **LX Music** source presets.
   - Import custom audio source plugins via remote URL or local `.js` files, supporting the PRTS `MusicPlugin` interface, MusicFree-style plugins, and **LX Music scripts** (executed in native `WebView` on Android and `WKWebView` on iOS, with `@update_url` online update checks).
   - Concurrent multi-source search, plugin priority ordering, and automatic silent fallback across sources on playback failure.

2. **Multi-Platform Playlist Import & Cross-Source Matching**
   - Parse public playlist or album share links (including short-link redirect tracking) and direct playlist IDs / `gcid` from **QQ Music, Kugou Music, NetEase Cloud Music, and Apple Music**.
   - Seamless fallback to **text/file batch import** (`Title - Artist`, `Artist - Title`, `.csv`, `.m3u`, `.json`) when hitting platform rate limits or anti-bot restrictions.
   - Automatic title normalization and fuzzy cross-source scoring after import, with **manual source re-matching** for any track on the playlist detail screen.

3. **Local Personalized Recommendations & Vertical Discovery Feed (For You)**
   - Purely local listening-taste profiling (favorites > full plays > playlist additions > skips).
   - Integrates the keyless **MusicBrainz** open music graph by default, with optional **Last.fm API Key** support in settings for enhanced recommendations; gracefully falls back to seed-artist search when offline or rate-limited.
   - Provides **Daily Signal**, **Drift FM**, **Playlist-Based Similar Recommendations**, and a vertical swipeable **For You** discovery feed.

4. **Full Player Experience + Android Floating Desktop Lyrics + In-App Updater**
   - Background playback, lock-screen/notification media controls, playback speed control, and audio interruption recovery powered by `react-native-track-player`.
   - Full-screen vinyl turntable player, synchronized scrolling LRC lyrics (tap any line to seek), play queue management, and offline audio cache vault.
   - Native Android **floating desktop lyrics** (draggable with touch-lock mode), plus daily startup update checks and in-app APK download/install via GitHub Releases.

5. **6 Switchable Themes + Frosted Glass Effects + Interactive Mascot**
   - 6 built-in themes: **EVA-01 Audio (`eva01`)**, **Endfield Paper & Ink (`endfieldLight`)**, **Endfield Night Shift (`endfieldDark`)**, **Soft Lavender (`lavender`)**, **Ivory Gold (`ivoryGold`)**, and **Obsidian Gold (`obsidianGold`)**.
   - Toggleable top/bottom frosted glass bars with adjustable transparency, an EVA-01 boot splash animation, and a draggable edge-docked mascot assistant (55 `.webp` sprites + `rig.json`).

6. **Podcasts & AI Bilingual Subtitles**
   - Built-in curated English/Japanese/Chinese podcast library, **Apple Podcasts / iTunes** & **Podcast Index** discovery, custom RSS subscriptions, masonry waterfall browsing, and **Whisper ASR + Chinese translation** bilingual subtitles.

---

## Project Structure

```text
.
├── App.tsx                                # Root navigation, persistent bottom dock, full player & modals
├── index.ts                               # Expo + TrackPlayer PlaybackService entry point
├── app.json                               # Expo config (OnkyoUnit01 / 音響再生装置 〇一)
├── android/                               # Android native project (includes DesktopLyrics & LxSandbox modules)
├── native-ios/ & plugins/                 # iOS WKWebView LX sandbox module & Expo Config Plugin
├── harmonyOS/                             # Native HarmonyOS NEXT (API 12+) ArkTS/ArkUI project
├── assets/mascot/                         # 55 .webp mascot sprites + rig.json
├── plugins-example/
│   └── custom-source-template.js          # Custom JS audio source plugin template
├── src/
│   ├── types/index.ts                     # Core domain models, plugin & podcast types
│   ├── theme/                             # 6 themes, frosted glass backdrop & chamfered industrial UI
│   ├── mascot/                            # Mascot asset mapping, FSM state machine & floating dock
│   ├── db/                                # expo-sqlite schema, DAO repositories, podcast & settings storage
│   ├── plugins/                           # JS/LX plugin sandbox runtime, built-in/preset sources, PluginManager
│   ├── services/
│   │   ├── player/                        # TrackPlayer wrapper, LRC parser, cache manager & desktop lyrics bridge
│   │   ├── importer/                      # QQ/Kugou/NetEase/Apple Music parsers & cross-source matcher
│   │   ├── podcast/                       # RSS parser, Apple/PodcastIndex search & AI bilingual subtitles
│   │   ├── discovery/                     # Vertical discovery feed service
│   │   ├── recommendation/                # Local taste profiler, MusicBrainz/Last.fm graph & recommender
│   │   └── updater/                       # GitHub Releases in-app version checker & APK updater
│   ├── store/useAppStore.ts               # Zustand global state store
│   ├── components/                        # Player modals, vinyl turntable, queue drawer, podcast views, boot splash
│   └── screens/                           # Home, Search, Library, PlaylistDetail, ImportWizard, Settings
└── __tests__/                             # Jest unit tests
```

---

## Local Development & Native Build Guide

> **Note**: Because this app depends on `react-native-track-player`, `expo-sqlite`, and custom native modules (`DesktopLyrics`, `LxSandbox`), it requires an **Expo Development Build (Prebuild)** and does not run in Expo Go.

### 1. Install Dependencies & Run Checks
```bash
npm install --legacy-peer-deps
npm run typecheck
npm test
```

### 2. Build & Run Native Projects (Android / iOS)
```bash
# Run on Android device or emulator (do not use --clean on android/ as it contains custom native modules)
npx expo run:android

# Run on iOS (requires macOS + Xcode)
npx expo prebuild --platform ios
npx expo run:ios
```

> **Windows Tip**: If Android Gradle encounters issues with non-ASCII characters in the path, copy the project to an ASCII-only path (e.g., `D:\prts-audio-terminal`) before building.

### 3. Writing & Importing Custom JS Audio Plugins
Refer to [plugins-example/custom-source-template.js](./plugins-example/custom-source-template.js) to implement `searchTracks` and `getMediaSource` (and optionally `getLyric`), then import it in **Settings & Style** via **URL** or **local `.js` file**. Compatible **LX Music** `.js` source scripts are also supported directly.

---

## Installing on HarmonyOS NEXT (HarmonyOS 6.1 / API 24+)

This repository includes a standalone native ArkTS / ArkUI project in [`harmonyOS/`](./harmonyOS/) (v1.2.3, zero third-party runtime dependencies; supports system `AVPlayer + AVSession` background controls, liquid-glass floating controls, 6 themes, NetEase/QQ playlist import with MSCD-first matching, recommended playlists, favorites, LX/JS source plugins, podcast bilingual subtitles, and system playback intents). See [harmonyOS/README.md](./harmonyOS/README.md) for full details.

### Option 1: Build Native `.hap` (3 Steps in DevEco Studio)

1. **Install DevEco Studio**: Download a DevEco Studio version matching HarmonyOS 6.1.1 (API 24) with the corresponding SDK, `ohpm`, and `hvigor`.
2. **Open Project & Auto-Sign**:
   - Click **Open** in DevEco Studio and select the `harmonyOS/` directory.
   - Connect your HarmonyOS device via USB with **USB Debugging** enabled in Developer Options.
   - Go to **File → Project Structure → Signing Configs**, check **Automatically generate signature**, and sign in with your Huawei account.
3. **Build & Install**:
   - Click the green **Run ▶** button (or run `hvigorw assembleHap`) to install the `.hap` onto your device in ~15–30 seconds.

### Option 2: Quick No-PC Install (via DroiTong / 卓易通)

If you prefer not to install DevEco Studio, you can run the Android APK via Huawei's compatibility container:

1. Install **「卓易通」 (DroiTong)** from Huawei AppGallery.
2. Download the latest Android APK (e.g., `OnkyoUnit01-v1.2.6.apk`) from the [Releases page](https://github.com/guresu-kakaka/mymusic/releases).
3. Open and install the `.apk` with **卓易通** to use the full Android build (with in-app updates).

---

## Podcast & AI Bilingual Subtitles Guide

### 1. Subscribing & Playing Podcasts
1. **Built-in Curated Podcasts**: Seeds 10 English/Japanese podcasts on first launch (BBC Global News, BBC 6 Minute English, NPR Life Kit / Planet Money, TED Talks Daily, NHK ラジオニュース, YUYUの日本語Podcast, Nihongo con Teppei, etc.), plus categorized Chinese Tech, Chinese Entertainment, English, and Japanese catalog libraries.
2. **Search & Top Charts**: Search podcasts or browse charts directly via **Apple Podcasts / iTunes**; optionally configure a `Podcast Index API Key / Secret` in **Settings** for extended search.
3. **Custom RSS Feeds**: Paste any standard podcast RSS/XML feed URL to subscribe, refresh episodes, and play.

### 2. Speech Transcription & Bilingual Subtitles
1. **Configure ASR API Key**:
   - Go to **Settings & Style → Podcast & AI Subtitles**.
   - Supports **Groq Whisper** (`https://api.groq.com/openai/v1`, model `whisper-large-v3-turbo`) by default, or any custom OpenAI-compatible endpoint (`asrBaseUrl` and `asrModel`).
   - Enter your `ASR API Key` and save.
2. **Generate & Switch Subtitles**:
   - While playing a foreign-language episode, trigger **Generate / Translate Subtitles** in the full-screen player to download the audio, transcribe via Whisper, and translate into Chinese.
   - Switch between **Bilingual / Original Only / Translation Only** modes in settings or the player, and tap any subtitle line to seek.
