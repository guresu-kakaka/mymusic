# PRTS Audio Terminal — 自由音源移动端音乐 App

一款基于 **React Native (TypeScript) + Expo Development Build (Prebuild)** 打造的**纯本地单机跨平台（iOS / Android）音乐播放器**。

采用致敬《明日方舟》罗德岛终端（PRTS）的**冷峻工业机能风 UI**，并深度集成工作区 `美术/` 目录中的全套 **55 张 `.webp` 状态立绘 + `rig.json` 锚点微动效**看板娘助手。

---

## 核心特性

1. **多源免费音乐聚合 + 自定义 JS 音源插件**
   - 开箱内置合规开放/免版税音源：**Jamendo CC** 与 **Internet Archive Audio**。
   - 支持通过远程 URL 或本地 `.js` 文件导入自定义音源插件（兼容 PRTS `MusicPlugin` 接口与 MusicFree 风格 `search()` 插件）。
   - 支持并发多源搜索、插件优先级排序，以及播放失败时自动静默切源容错（最多切换 2 个备选源）。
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
│   ├── types/index.ts                     # 核心领域模型、插件接口与看板娘类型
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
