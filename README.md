# PRTS Audio Terminal — 自由音源移动端音乐 App

一款**纯本地单机跨平台（iOS / Android）音乐播放器**。

---

## 核心特性

1. **多源免费音乐聚合 + 自定义 JS 音源插件**
   - 开箱内置合规开放/免版税音源：**Jamendo CC** 与 **Internet Archive Audio**。
   - 支持通过远程 URL 或本地 `.js` 文件导入自定义音源插件（兼容 PRTS `MusicPlugin` 接口与 MusicFree 风格 `search()` 插件）。
   - 支持并发多源搜索、插件优先级排序，以及播放失败时自动静默切源容错。
2. **QQ 音乐 / 酷狗音乐歌单导入**
   - 支持解析公开歌单分享链接（含短链重定向跟踪）与直接歌单 ID / `gcid`。
   - 遇到平台风控或访问限制时自动提示并无缝切换至**文本/文件批量导入兜底**（支持 `歌名 - 歌手`、`歌手 - 歌名`、`.csv`、`.m3u`、`.json`）。
   - 导入后自动执行标题清洗与跨源模糊打分匹配，支持在歌单详情页对任意曲目**手动搜索换源**。
3. **基于歌单的本地个性化推荐**
   - 纯本地计算听歌画像（红心收藏 > 完整播放 > 歌单收录 > 跳过降权）。
   - 默认接入免 API Key 的 **MusicBrainz** 开放音乐图谱，并支持在设置中选填免费 **Last.fm API Key** 增强推荐精度；离线或限流时自动降级为种子艺人直搜。
   - 首页提供「每日推荐 // DAILY SIGNAL」、「相似漫游 // DRIFT FM」及「按歌单生成相似推荐」，附带清晰推荐理由。
4. **完整播放器体验**
   - 基于 `react-native-track-player` 实现后台播放、锁屏/通知栏控制与音频打断恢复。
   - 支持 LRC 同步滚动歌词（点击歌词行可直接 Seek 跳转）、播放队列排序/移除、离线音频缓存仓，以及基于专辑封面的克制动态光条。
5. **明日方舟 PRTS 终端 UI + 交互式看板娘**
   - 45° 斜切角卡片（`ChamferCard`）、直角瞄准框、警示斜纹（`HazardBar`）、双语机能排版与等宽数字刻度。
   - 首页 Lobby 看板娘 + 非首页可拖拽贴边悬浮助手，完整联动播放、搜索、歌单导入、时段问候、节日彩蛋与摸头/连戳互动链。

---

## 目录结构

```text
.
├── App.tsx                                # 主导航、Mini播控条、全局全屏播放器与贴边看板娘
├── index.ts                               # Expo + TrackPlayer PlaybackService 注册入口
├── assets/mascot/                         # 55 张 .webp 看板娘立绘 + rig.json（源自 美术/）
├── plugins-example/
│   └── custom-source-template.js          # 自定义 JS 音源插件开发模板
├── src/
│   ├── types/index.ts                     # 核心领域模型、插件接口
│   ├── theme/                             # 明日方舟冷暗色板与 SVG 切角工业组件
│   ├── mascot/                            # 静态资源映射、状态机 FSM、MascotView、悬浮贴边组件
│   ├── db/                                # expo-sqlite 表结构、DAO 仓库、MMKV 配置存储
│   ├── plugins/                           # 安全 JS 插件运行时、内置开放音源、PluginManager
│   ├── services/
│   │   ├── player/                        # TrackPlayer 封装、LRC 解析器、离线缓存管理器
│   │   ├── importer/                      # QQ/酷狗链接解析、文本批量解析、跨源模糊匹配引擎
│   │   └── recommendation/                # 本地兴趣画像、MusicBrainz/Last.fm 图谱与推荐引擎
│   ├── store/useAppStore.ts               # Zustand 全局状态管理
│   ├── components/                        # MiniPlayerBar、FullPlayerModal
│   └── screens/                           # Home、Search、Library、PlaylistDetail、ImportWizard、Settings
└── __tests__/                             # Jest 单元测试（LRC、导入与匹配、画像、看板娘FSM、插件运行时）
```

---

## 本地开发与原生构建指南

> **注意**：因项目依赖 `react-native-track-player` 与原生 SQLite/MMKV 模块，需使用 **Expo Development Build（Prebuild）** 运行，不支持 Expo Go 沙盒。

### 1. 安装依赖与运行检查
```bash
npm install --legacy-peer-deps
npm run typecheck
npm test
```

### 2. 生成原生工程并运行（Android / iOS）
```bash
# 生成 android/ 与 ios/ 原生工程
npx expo prebuild

# 运行 Android 真机或模拟器
npx expo run:android

# 运行 iOS（需 macOS + Xcode）
npx expo run:ios
```

> **Windows 提示**：若 Android Gradle 构建遇到中文路径兼容性问题，建议将本目录复制至纯英文路径（例如 `D:\prts-audio-terminal`）后再执行 `npx expo prebuild` 与 `npx expo run:android`。

### 3. 编写与导入自定义 JS 音源插件
参考 [plugins-example/custom-source-template.js](./plugins-example/custom-source-template.js)，实现 `searchTracks` 与 `getMediaSource`（可选 `getLyric`）后，在 App 内进入 **SYSTEM（设置与插件）** 页面，通过 **URL 导入** 或 **本地 `.js` 文件导入** 即可生效。

---

## 装机到纯血鸿蒙手机（HarmonyOS 6.1 / API 24+）教程

仓库已提供独立纯原生 ArkTS / ArkUI 工程目录 [`harmonyOS/`](./harmonyOS/)（当前版本 1.2.3，零三方运行时依赖；支持系统 `AVPlayer + AVSession` 后台播控、液态玻璃悬浮控件、6 套主题、网易云 / QQ 歌单导入与 MSCD 优先匹配、真实推荐歌单、歌单收藏、LX / JS 音源插件、播客双语字幕与系统播放意图）。完整功能清单与编译说明见 [harmonyOS/README.md](./harmonyOS/README.md)。

### 方式一：原生 `.hap` 编译安装（DevEco Studio 3 步）

1. **安装 DevEco Studio**：下载与 HarmonyOS 6.1.1（API 24）匹配的 DevEco Studio 版本（自带对应 SDK、`ohpm` 与 `hvigor`）。
2. **打开工程并自动签名**：
   - 在 DevEco Studio 中点击 **Open**，选择本仓库内的 `harmonyOS/` 目录。
   - 用数据线连接纯血鸿蒙手机（手机需在「设置 → 系统 → 开发者选项」打开 **USB 调试**）。
   - 点击菜单 **File → Project Structure → Signing Configs**，勾选 **Automatically generate signature** 并登录华为账号完成真机调试签名。
3. **一键编译安装**：
   - 点击顶部绿色 **Run ▶** 按钮（或运行 `hvigorw assembleHap`），约 15～30 秒即可将 `.hap` 安装到纯血鸿蒙手机。

### 方式二：免电脑快速方案（卓易通直接装 APK）

如果不想安装 DevEco Studio，也可以直接在纯血鸿蒙手机上使用华为官方兼容容器：

1. 在华为应用市场搜索并安装 **「卓易通」**。
2. 前往本仓库 [Releases 页面](https://github.com/guresu-kakaka/mymusic/releases) 下载最新 Android 安装包（如 `OnkyoUnit01-v1.2.3.apk`）。
3. 通过「卓易通」打开并安装该 `.apk`，即可在桌面生成图标直接使用完整版功能（支持 App 内一键更新）。

> 更多鸿蒙原生版细节请见 [harmonyOS/README.md](./harmonyOS/README.md)。

---

## 播客（Podcast）与 AI 双语字幕翻译使用指南

### 1. 播客订阅与播放
1. **内置精选播客**：首次启动默认预置 10 个英语/日语播客（BBC Global News、BBC 6 Minute English、NPR Life Kit / Planet Money、TED Talks Daily、NHK ラジオニュース、YUYUの日本語Podcast、Nihongo con Teppei 等），并在播客库中提供中文科技、中文泛娱乐、英语、日语分类扩展库。
2. **搜索与榜单发现**：在播客页面可直接通过 **Apple Podcasts / iTunes** 公开接口检索播客或浏览热门榜单；如需扩展搜索，可在 **设置** 中选填 `Podcast Index API Key / Secret`。
3. **自定义 RSS 订阅**：支持直接粘贴任意标准播客 RSS/XML 订阅地址进行订阅、刷新单集与播放。

### 2. 播客语音转写与双语字幕翻译
1. **配置 ASR 语音识别 Key**：
   - 进入 **设置与风格 → 播客与 AI 字幕**。
   - 默认支持 **Groq Whisper**（`https://api.groq.com/openai/v1`，模型 `whisper-large-v3-turbo`），也可切换为自定义 OpenAI 兼容接口（修改 `asrBaseUrl` 与 `asrModel`）。
   - 填入对应的 `ASR API Key` 并保存。
2. **生成与切换双语字幕**：
   - 播放外语播客单集时，在全屏播放器中触发**字幕生成 / 翻译**，系统会自动下载音频片段进行 Whisper 转写并翻译为中文。
   - 支持在设置或播放器中切换字幕显示模式（双语对照 / 仅原文 / 仅译文），并支持点击字幕行跳转播放进度。
