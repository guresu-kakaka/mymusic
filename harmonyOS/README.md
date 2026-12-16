# 音響再生装置 〇一 · HarmonyOS 原生版

基于 **ArkTS / ArkUI Stage 模型**构建的纯血鸿蒙音乐与播客客户端，`bundleName` 为 `com.onkyo.unit01`。工程零三方运行时依赖（`oh-package.json5` 无外部依赖），使用系统 `AVPlayer`、`AVSession`、`backgroundTaskManager` 与 `UIMaterial` 液态玻璃能力，支持手机 / 平板与高刷新率屏幕。

- 当前版本：**1.2.3**（versionCode `1002003`）
- 兼容 SDK：HarmonyOS 6.1.1（API 24），目标 API 26
- 网络权限：`ohos.permission.INTERNET`
- 后台播放：`ohos.permission.KEEP_BACKGROUND_RUNNING` + `audioPlayback` 后台模式

---

## 功能特性

### 音乐播放
- 系统级后台播放与锁屏 / 控制中心播控（`AVSession`），支持播放、暂停、切歌、进度拖动与音频焦点打断恢复。
- 顺序播放、单曲循环、随机播放、播放队列移除 / 排序 / 上一首下一首。
- 同步 LRC 歌词、点击歌词行跳转、当前行高亮与滚动性能优化；支持歌词双语对照翻译。
- 播放失败自动识别试听 / 版权限制 / 网络或解码错误，并在多个音源之间静默切换兜底。
- 全屏播放器：黑胶唱片、唱臂、收藏、缓存、队列与倍速等控件。

### 歌单、推荐与收藏
- 网易云音乐、QQ 音乐公开歌单链接解析（含短链重定向），以及 `歌名 - 歌手`、CSV / M3U / JSON 等文本批量导入。
- 导入后按标题清洗与跨源模糊匹配（MSCD 优先），支持在歌单详情中对任意曲目手动搜索、换源与重新匹配。
- 首页「推荐」接入真实网易云歌单，支持分类切换、下拉加载更多与歌单卡片直达。
- 基于本地听歌画像（收藏、完整播放、歌单收录、跳过降权）的个性化推荐，并给出推荐理由。
- 歌单收藏持久化（含旧数据迁移），「我的」页统一管理收藏、本地、最近播放与导入记录。
- 歌单详情采用封面渐变头图、紧凑歌曲列表与行封面；底部悬浮迷你播放条使用官方液态玻璃材质，歌曲可从玻璃后方穿过，列表末尾预留安全区占位。
- 顶部毛玻璃随滚动渐进增强，返回按钮由「箭头 + 返回」胶囊平滑收缩为玻璃圆形按钮。

### 播客与双语字幕
- 内置中 / 英 / 日精选播客，支持 Apple Podcasts / iTunes 与 Podcast Index 搜索、榜单发现。
- 自定义 RSS 订阅、单集刷新、`0.75x–2.0x` 倍速与 `-15s / +30s` 跳转。
- 外语播客可通过 Groq Whisper 或自定义 OpenAI 兼容 ASR 接口生成转写，并翻译为中文；支持双语对照 / 仅原文 / 仅译文切换，点击字幕行跳转进度。

### 音源与 JS 插件
- 内置 Jamendo、Internet Archive 等开放音源（`MusicPlugin` 接口）。
- 独立 JS 沙箱（`JsSandboxService`）与 HTTP 桥接，支持导入远程 URL 或本地 `.js` 音源插件。
- 兼容 LX Music 风格脚本引擎（`LxEngine`），内置多套音源预设与 `lx_bridge.js` 桥接脚本，支持多源并发搜索、优先级排序与失败自动切源。

### 主题、界面与系统能力
- 6 套主题即时切换：初号机 EVA-01、柔雾薰衣草、象牙鎏金、曜石黑金、终末地工业浅色 / 深色，支持跟随系统深浅色。
- 沉浸式状态栏与底部安全区适配、EVA 启动页、统一的单色矢量图标规范（对称路径、等粗笔画、镂空使用 evenodd 复合填充）。
- 液态玻璃（`UIMaterial` / `systemMaterial`）悬浮导航与播放控件，适配浅色 / 深色模式。
- `InsightIntent` 系统意图与 `IntentPlaybackService`，支持系统级播放意图接入。
- 本地存储、离线缓存与旧版本数据迁移；系统返回栈统一管理（`BackDispatcher`）。

---

## 目录结构

```text
harmonyOS/
├── AppScope/app.json5                  # 应用名、bundleName、版本号
├── build-profile.json5                 # 兼容 / 目标 SDK、签名与构建配置
└── entry/src/main/
    ├── module.json5                    # Ability、权限、后台模式、UIMaterial 元数据
    ├── ets/
    │   ├── entryability/               # EntryAbility、InsightIntent 执行器
    │   ├── pages/Index.ets             # 首页 / 搜索 / 播客 / 我的 主框架
    │   ├── components/                 # 播放器、歌单详情、导入向导、播客、设置、图标等
    │   ├── service/                    # 播放、音源、歌单导入、播客、推荐、缓存、HTTP
    │   │   └── plugins/               # 内置音源、JS 沙箱、LX 引擎、插件管理
    │   ├── store/                      # 本地持久化、窗口安全区
    │   ├── theme/Themes.ets             # 6 套主题色板
    │   └── model/Types.ets             # 领域模型与插件接口
    └── resources/
        ├── base/media/                 # 矢量图标与图片资源
        ├── base/profile/               # InsightIntent 等系统配置
        └── rawfile/                    # LX 桥接脚本与音源预设
```

---

## 编译与安装

### 方式一：DevEco Studio（推荐）

1. 安装与 `compileSdk 24`（HarmonyOS 6.1.1）匹配的 DevEco Studio 版本。
2. 选择 **Open**，打开本目录 `harmonyOS/`。
3. 连接开启「USB 调试」的鸿蒙手机，在 **File → Project Structure → Signing Configs** 中勾选自动签名并登录华为账号。
4. 点击 **Run ▶**，或使用命令行构建：

```powershell
$env:DEVECO_SDK_HOME = "<DevEco Studio 安装目录>\sdk"
$env:JAVA_HOME       = "<DevEco Studio 安装目录>\jbr"
node "<DevEco Studio 安装目录>\tools\hvigor\bin\hvigorw.js" `
  --mode module -p product=default -p module=entry@default `
  -p buildMode=debug assembleHap
```

构建产物位于：

```text
entry/build/default/outputs/default/entry-default-signed.hap
```

### 方式二：免电脑安装 Android 兼容包

若不使用 DevEco Studio，可通过华为官方兼容容器（如「卓易通」）安装仓库 Releases 中的 Android APK，详见仓库根目录 [README](../README.md)。

---

## 数据与隐私

- 歌单、收藏、播放历史、设置与缓存均保存在设备本地，卸载应用会清除。
- 网络请求仅用于音源搜索 / 播放、歌单解析、播客订阅与可选的 ASR / 翻译服务；ASR 等第三方 Key 由用户在设置中自行填写。
- 签名证书、`.sign/`、`.signing/`、`build/`、`.idea/` 等均已在 `.gitignore` 中忽略，不会提交到仓库。

---

## 相关文档

- 仓库总览与 Android / iOS 版本说明：[../README.md](../README.md)
- 播客与 AI 双语字幕使用指南：见根目录 README「播客（Podcast）与 AI 双语字幕翻译」章节。
