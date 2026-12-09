# 自由音源移动端音乐 App — 工程级开发提示词（Master Prompt）与实施计划（Plan）

> 本文档基于已确认的产品与技术决策生成，可直接将「第一部分：Master Prompt」完整复制给 AI 编程助手（如 Antigravity、Cursor、Claude Code 等）从零搭建项目；「第二部分：分阶段实施计划」用于把控研发节奏与验收节点。

---

## 第一部分：可直接使用的 Master Prompt

```markdown
# 角色与目标
你是一位资深 React Native（TypeScript）全栈移动端架构师与音频应用工程师。请从零设计并实现一款跨平台（iOS / Android）**纯本地单机运行的音乐播放器 App**。

App 核心定位：
1. **无自建后端**：所有歌单解析、音源搜索、本地存储、推荐计算与音频缓存均在手机端本地完成。
2. **多源免费音乐聚合**：内置合规开放/免版税音源作为开箱示例，并支持用户通过 URL 或本地文件导入自定义 JS 音源插件。
3. **QQ 音乐 / 酷狗音乐歌单导入**：支持解析公开歌单分享链接与歌单 ID，并提供文本/文件批量导入作为兜底；导入后自动跨音源匹配可播放源。
4. **基于歌单的个性化推荐**：结合本地听歌与歌单画像，调用公开音乐图谱 API 生成相似推荐，并自动映射为可播放曲目与推荐理由。
5. **标准完整播放器体验**：后台播放、锁屏媒体控制、LRC 同步滚动歌词、播放队列管理、离线音频缓存。
6. **明日方舟（Arknights / PRTS 终端）UI 风格 + 看板娘交互系统**：冷峻工业机能风视觉体系，结合工作区 `美术/` 目录中的全套 `.webp` 状态立绘与 `rig.json` 锚点数据，打造具备实时状态联动、触摸反馈与可拖拽贴边停靠的看板娘助手。

---

# 一、技术栈与工程约束

- **框架与构建**：React Native + TypeScript + **Expo Development Build（Prebuild / Bare Workflow）**（注意：因需使用原生后台音频和本地 SQLite，不得依赖 Expo Go 沙盒限制）。
- **导航**：`@react-navigation/native`（Bottom Tabs + Native Stack）或 `expo-router`。
- **状态管理**：`zustand`（管理播放器实时状态、播放队列、插件注册表、主题动态色）。
- **本地存储**：
  - `expo-sqlite`（或 `react-native-quick-sqlite`）：存储歌曲元数据、歌单、导入匹配状态、播放历史、推荐缓存。
  - `react-native-mmkv`：存储轻量配置（循环模式、插件启用状态、缓存上限、可选 Last.fm Key 等）。
- **音频内核与后台控制**：`react-native-track-player`
  - 必须完整注册 PlaybackService，支持 iOS/Android 后台播放、锁屏/通知栏控制（播放/暂停、上一首/下一首、进度条拖拽）、音频焦点打断恢复（来电/耳机拔出自动暂停）。
- **文件系统与离线缓存**：`expo-file-system`（管理离线音频 `.mp3/.m4a/.flac` 缓存、缓存大小统计与清理）。
- **UI、图形与动效**：`react-native-reanimated`、`react-native-gesture-handler`、`react-native-svg`（绘制 45° 切角容器、战术瞄准角标与警示斜纹）、`expo-image`（高效加载与预加载 `.webp` 看板娘状态立绘，确保状态切换零闪烁）、`expo-linear-gradient`、`expo-blur`、`react-native-image-colors`（提取专辑封面主色作为克制的战术氛围光条）。

---

# 二、核心模块与架构设计

请采用清晰的分层架构组织代码：
- `assets/mascot/`：直接复用/拷贝项目根目录 `美术/` 中的全部 55 张 `.webp` 立绘与 `rig.json`
- `src/types/`：核心领域模型、插件接口与看板娘状态机类型定义
- `src/theme/`：明日方舟工业机能风 Design Tokens（色板、斜切角 SVG 容器、等宽字体、警示纹组件）
- `src/mascot/`：看板娘状态机（Mascot FSM）、`rig.json` 锚点微动效驱动、时段/节日检测、贴边悬浮组件
- `src/db/`：SQLite 初始化、迁移脚本与 DAO 封装
- `src/plugins/`：JS 音源插件运行时、内置开放音源、插件管理器
- `src/services/importer/`：QQ 音乐 / 酷狗音乐歌单解析器、文本批量解析器、跨源曲目匹配引擎
- `src/services/recommendation/`：本地听歌画像分析器 + MusicBrainz/ListenBrainz（及可选 Last.fm）推荐引擎
- `src/services/player/`：TrackPlayer 封装、自动切源容错中间件、LRC 歌词解析器、离线缓存管理器
- `src/screens/` & `src/components/`：UI 页面与通用组件

## 1. 标准化 JS 音源插件体系（Plugin Engine）
设计类似 MusicFree 风格的标准化 `MusicPlugin` 接口规范：

```ts
export interface TrackMeta {
  id: string;                 // 插件内唯一曲目 ID
  pluginId: string;           // 所属插件 ID
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  extra?: Record<string, unknown>;
}

export interface MediaSourceResult {
  url: string;
  headers?: Record<string, string>;
  quality?: 'standard' | 'high' | 'lossless';
  mimeType?: string;
}

export interface MusicPlugin {
  id: string;
  name: string;
  version: string;
  author?: string;
  supportedFeatures: Array<'search' | 'getMediaSource' | 'getLyric' | 'getPlaylist'>;
  searchTracks(query: string, page?: number, limit?: number): Promise<{
    items: TrackMeta[];
    hasMore: boolean;
  }>;
  getMediaSource(track: TrackMeta, quality?: string): Promise<MediaSourceResult | null>;
  getLyric?(track: TrackMeta): Promise<string | null>; // 返回标准 LRC 文本
}
```

### 运行时与合规要求：
1. **沙盒执行与超时保护**：编写安全的插件加载器，为插件注入受控的上下文能力（如超时受限的 HTTP `request` 工具和基础加密/编码辅助），对所有插件方法调用包裹 `try/catch` 和超时控制（如 8000ms），单个插件异常绝不可导致 App 崩溃。
2. **内置开箱音源（合规优先）**：内置 1~2 个实现上述 `MusicPlugin` 接口的开放/免版税音源（如 **Internet Archive Audio** 公开音频接口、**Jamendo** 开放曲库接口），确保用户安装 App 后无需配置即可直接搜索与播放免费音乐。不得在核心仓库中硬编码任何受版权保护商业平台的破解或盗版爬取代码。
3. **插件管理 UI**：支持用户通过**远程 URL** 或 **本地 `.js` 文件**导入自定义音源插件，支持启用/禁用、调整搜索优先级、一键更新或卸载。
4. **多源聚合搜索 & 播控自动切源容错**：
   - 搜索时并发查询所有已启用插件，按插件优先级与关键词匹配度聚合展示，并标注音源标签。
   - 播放某首歌曲前，先检查本地离线缓存；若无缓存则调用对应插件 `getMediaSource`；若链接失效或加载失败，自动按「歌名 + 歌手」在其他已启用音源中静默尝试备选源（最多切换 2 次），全部失败则友好提示并跳至下一曲。

## 2. QQ 音乐 / 酷狗音乐歌单导入与跨源匹配
实现 `src/services/importer/` 模块，包含以下能力：
1. **多格式输入识别**：
   - **QQ 音乐**：识别常见分享链接（含短链重定向跟踪提取 `id` / `dissid`）或直接输入纯数字歌单 ID。
   - **酷狗音乐**：识别分享链接 / 酷狗口令链接中的歌单标识（`gcid` / `specialid` / 分享页参数）或歌单 ID。
   - **文本 / 文件兜底**：当目标页面返回反爬验证、风控拦截或结构改版时，明确提示用户“当前链接受平台限制无法直接读取”，并引导一键切换至**文本批量导入**（支持每行 `歌名 - 歌手`、`歌手 - 歌名`，或导入 `.txt/.csv/.json/.m3u`）。严禁尝试绕过任何 CAPTCHA 或人机验证。
2. **歌单元数据提取**：解析出歌单名称、简介、封面图以及每首歌的 `rawTitle`、`rawArtist`、`rawAlbum`、`rawDurationMs`。
3. **跨源模糊匹配引擎（Track Matcher）**：
   - 对每首导入曲目进行文本清洗（去除 `(Live)`、`(feat. xxx)`、`（伴奏）`、多余空格、全角转半角）。
   - 按优先级调用已启用的音源插件进行搜索，采用综合评分选出最佳匹配：
     - 标题归一化相似度 + 歌手包含匹配度 + 时长偏差惩罚（偏差 ≤ 5 秒加分，> 15 秒降权）。
   - 记录匹配状态：`matched`（已匹配可播源）、`unmatched`（暂未找到可用源）、`manual`（用户手动指定）。
   - 导入详情页支持查看匹配进度条，支持对未匹配或匹配错版本的歌曲点击「**手动搜索换源**」。

## 3. 基于用户歌单的音乐推荐引擎
实现 `src/services/recommendation/` 模块，完全在本地驱动，无需自建服务器：
1. **本地兴趣画像（Local Taste Profiler）**：
   - 扫描本地 SQLite 中的用户歌单（含导入歌单与自建歌单）、红心收藏与播放历史。
   - 计算歌手权重、曲风/标签权重（权重规则：红心收藏 > 完整播完 > 加入歌单 > 频繁跳过负权重）。
   - 提取 Top N 种子曲目（Seed Tracks）与 Top M 种子歌手（Seed Artists）。
2. **公开音乐图谱候选生成**：
   - 默认接入无需注册 API Key 即可调用的开放图谱：**ListenBrainz / MusicBrainz** 相似艺人、相似录音或标签推荐接口（请求头规范携带 App `User-Agent`）。
   - 同时支持用户在「设置」中选填免费的 **Last.fm API Key**（存在则优先/融合调用 `track.getSimilar` 与 `artist.getSimilar` 获取更丰富候选）。
   - 若设备完全离线或外部图谱限流，自动降级为「本地画像种子歌手/标签 + 已安装音源插件相关搜索」。
3. **可播放映射与可解释性**：
   - 将推荐候选过滤掉用户已在歌单中听过或标记不喜欢的曲目，通过已启用的免费音源自动匹配可播放源（仅保留可播放的推荐结果）。
   - 为每首推荐歌曲生成清晰的推荐理由标签（如：`因为你常听「周杰伦」`、`来自你的歌单「夜间微醺」相似风格`）。
   - 首页提供「每日推荐歌单（20~30 首）」、「相似风格漫游（私人 FM 流式播放）」及「按歌单生成相似推荐」入口。

## 4. 本地 SQLite 数据库设计
请在 `src/db/schema.ts` 中设计并实现以下表结构（带必要索引与外键约束）：
1. `plugins`：`id TEXT PRIMARY KEY`, `name TEXT`, `version TEXT`, `source_url TEXT`, `code TEXT`, `enabled INTEGER`, `priority INTEGER`, `created_at INTEGER`
2. `tracks`：`id TEXT PRIMARY KEY`, `plugin_id TEXT`, `external_id TEXT`, `title TEXT`, `artist TEXT`, `album TEXT`, `duration_ms INTEGER`, `cover_url TEXT`, `extra_json TEXT`, `cached_path TEXT`, `cache_size INTEGER`, `is_favorite INTEGER DEFAULT 0`, `created_at INTEGER`
3. `playlists`：`id TEXT PRIMARY KEY`, `name TEXT`, `description TEXT`, `cover_url TEXT`, `origin_platform TEXT` (`'local' | 'qq' | 'kugou'`), `origin_id TEXT`, `origin_url TEXT`, `created_at INTEGER`, `updated_at INTEGER`
4. `playlist_tracks`：`id INTEGER PRIMARY KEY AUTOINCREMENT`, `playlist_id TEXT`, `track_id TEXT`, `position INTEGER`, `match_status TEXT` (`'matched' | 'unmatched' | 'manual'`), `raw_title TEXT`, `raw_artist TEXT`, `raw_duration_ms INTEGER`
5. `play_history`：`id INTEGER PRIMARY KEY AUTOINCREMENT`, `track_id TEXT`, `played_at INTEGER`, `play_duration_ms INTEGER`, `completed INTEGER`, `skipped INTEGER`
6. `recommendations_cache`：`id INTEGER PRIMARY KEY AUTOINCREMENT`, `batch_date TEXT`, `track_id TEXT`, `reason TEXT`, `score REAL`, `seed_info TEXT`

---

# 三、明日方舟（Arknights）UI 风格与看板娘系统规范

## 1. 明日方舟工业机能风视觉体系（PRTS Terminal UI）
整体视觉致敬《明日方舟》罗德岛终端（PRTS / Rhodes Island）的**冷峻工业机能风（Industrial Tactical UI）**：

- **色彩系统（Design Tokens）**：
  - **主背景层级**：冷调炭黑 `#0D0F12`、工业暗灰 `#15181E`、面板表面 `#1E232B`（叠微弱 1px 点阵/工程网格底纹）。
  - **文字层级**：高对比纯白 `#F2F4F8`、技术银灰 `#9AA4B2`、低对比编码灰 `#5B6573`。
  - **战术强调色**：
    - 终端青蓝 `#00B8F0` / `#22BBFF`（导航高亮、音频波形、活跃插件、已匹配状态）
    - 警示工业黄 `#F5C400` / 战术橙 `#FF6B00`（主操作 CTA、播放进度条高亮、导入按钮、高优先级标签）
    - 告警红 `#E53935`（未匹配曲目、切源失败、危险清理操作）
  - **专辑动态取色融合**：全屏播放器仍提取专辑封面主色，但以**克制的低饱和背景光晕 + 细亮边战术指示条**融入暗黑工业底板，避免破坏整体冷峻锐利感。
- **几何与排版特征**：
  - **硬朗切角（Chamfered Corners）**：卡片、按钮、弹窗弃用大圆角，统一采用 `0~2px` 直角或 `45°` 斜切角（使用 `react-native-svg` 裁剪/描边），辅以 `1px` 半透明工业边框（`rgba(255,255,255,0.12)`）及四角直角瞄准框（`┌ ┐ └ ┘`）。
  - **双语机能排版**：中文粗体主标题搭配小号大写英文副标或半透明背景水印（如 `TERMINAL // AUDIO`、`SIGNAL SEARCH`、`ARCHIVE // PLAYLIST`、`RECOMMENDATION MATRIX`）；所有时长、曲目序号（`01 / 24`）、匹配率（`MATCH 94%`）、缓存大小统一采用等宽数字字体（`tabular-nums` / Monospace）。
  - **装饰细节**：在卡片边缘、进度条与加载条中适度融入 45° 斜线警示纹（Hazard Stripes）、微型刻度尺、状态指示灯（绿/青/黄闪烁点）与斜切平行四边形音源 Badge。

## 2. 看板娘系统设计（基于 `美术/` 资源包）
将项目根目录 `美术/` 中的全部 **55 个 `.webp` 立绘** 与 **`rig.json`** 整合至 `assets/mascot/`，构建贯穿全局的交互式看板娘助手：

### A. `rig.json` 骨骼与锚点微动效
`rig.json` 为每张 `.webp` 立绘记录了精准像素元数据：`size`（画布宽高）、`eyes`（双眼坐标）、`blink`（眨眼锚点）、`ahoge`（呆毛锚点）、`earL` / `earR`（双耳坐标）、`tail` / `tailRect`（尾巴控制点与包围盒）。
- 基于 `expo-image` 预加载常用状态立绘，并结合 `react-native-reanimated` 与 `rig.json` 坐标实现轻量级程序化微动效：
  - **待机呼吸律动**：轻微周期性纵向缩放/浮动（听歌状态下可随节奏轻晃）。
  - **眼部/交互响应**：支持根据 `eyes`/`blink` 坐标做轻量眨眼遮罩或在触摸 `earL`/`earR`/`ahoge` 区域时触发对应反馈（如摸头触发 `pat.webp`）。
  - 设置中提供「看板娘微动效开关」与「看板娘显示/隐藏开关」。

### B. 完整业务状态机映射（Mascot FSM）
看板娘根据 App 实时状态、系统时间、节假日与用户交互自动切换立绘，并搭配 PRTS 终端风格气泡短句（简短克制，支持点击关闭）：

| 触发场景 | 对应 `.webp` 立绘 | 交互与表现说明 |
| :--- | :--- | :--- |
| **首页待机 / 空闲轮换** | `idle.webp`, `idle-2.webp`, `idle-3.webp`, `stretch.webp`, `yawn.webp`, `float.webp` | 待机时随机柔和轮换；长时间无操作且未播歌切换 `sleeping.webp` |
| **时段首次打开问候** | `greet_dawn`, `greet_morning`, `greet_noon`, `greet_afternoon`, `greet_evening`, `greet_night`, `bye` | 按本地小时自动触发对应时段问候立绘与终端迎宾词 |
| **节假日彩蛋** | `fest_newyear`, `fest_spring`, `fest_lantern`, `fest_dragonboat`, `fest_midautumn`, `fest_national`, `fest_halloween`, `fest_christmas` | 命中公历/农历节日当天优先展示对应节日限定立绘 |
| **正在播放音乐** | `listening.webp`, `hum.webp`, `happy.webp`, `redhot.webp` | 正常播放用 `listening`/`hum`；收藏红心或推荐命中切 `happy`；连续切高能/热歌切 `redhot` |
| **多源搜索 / 推荐计算** | `searching.webp`, `thinking.webp`, `delegating.webp` | 多音源聚合搜索时展示 `searching`；推荐引擎计算画像与拉取图谱时展示 `thinking` |
| **歌单导入与跨源匹配** | `reading.webp`, `running.webp`, `writing.webp`, `busy_left`, `busy_right`, `swamped_left`, `swamped_right`, `proud.webp` | 解析链接用 `reading`；批量匹配用 `running`/`busy_*`；大歌单（>100首）用 `swamped_*`；写入完成用 `writing` → `proud` |
| **异常 / 提示 / 需换源** | `oops.webp`, `dizzy.webp`, `asking.webp`, `surprised.webp`, `update.webp` | 切源失败或未匹配展示 `oops`；限流/超时展示 `dizzy`；引导手动换源/文本兜底展示 `asking`；插件更新展示 `update` |
| **触摸与彩蛋互动** | `pat.webp`, `annoyed.webp`, `puffed.webp`, `sulk.webp`, `coaxed.webp`, `forgiven.webp` | 轻抚头部触发 `pat`；短时间连戳多次依次触发 `annoyed` → `puffed` → `sulk`；再轻抚可触发 `coaxed` → `forgiven` |
| **屏幕边缘停靠（悬浮球模式）** | `edge_left.webp`, `edge_left_peek.webp`, `edge_right.webp`, `edge_right_peek.webp`, `compact.webp` | 非首页时可拖拽贴附屏幕左/右边缘，自动切换 `edge_left/right`；有播放事件或新推荐时探头切换 `*_peek` |

## 3. 页面结构与交互布局（Arknights Lobby 风格）

1. **底部战术导航栏（4 个 Tab）+ 全局工业风 Mini 播控条**：
   - **终端首页（Home / Lobby）**：致敬明日方舟主界面布局——左侧/中偏左为大尺寸**看板娘互动区**（支持触摸互动 + PRTS 气泡台词），右侧为带微斜切角与英文字标的战术功能卡片区：`每日推荐 // DAILY SIGNAL`、`相似漫游 // DRIFT FM`、`按歌单推荐 // MATRIX`、`快速导入 // IMPORT`。
   - **信号检索（Search）**：顶部锐利直角搜索框、历史检索标签、多音源斜切 Tab 切换与聚合列表（标注音源 Badge、缓存状态灯与等宽时长）。
   - **档案库（Library）**：我喜欢的音乐、离线缓存仓、自建与导入歌单列表（标注 `QQ` / `KUGOU` / `LOCAL` 工业平台角标），顶部设高对比警示黄「`+ IMPORT PLAYLIST`」按钮。
   - **系统与插件（Settings）**：音源插件管理（URL/本地 `.js` 导入、优先级排序、状态灯开关）、离线缓存仓管理、推荐图谱配置（可选 Last.fm Key）、看板娘显示与微动效设置。
2. **全屏播放器终端（Full Player Modal）**：
   - 工业暗灰底板叠加专辑封面低饱和氛围光与细亮边刻度线。
   - 支持三视图切换：**战术专辑封面视图 ↔ LRC 同步滚动歌词视图 ↔ 看板娘陪听视图（`listening` / `hum` + 实时节奏律动）**；点击任意歌词行可直接 Seek 跳转。
   - 完整播控区：收藏红心、离线缓存下载、循环模式（顺序 / 列表循环 / 单曲循环 / 随机）、上/下一首、播放暂停、棱角进度条与播放队列抽屉（支持拖拽排序与移除）。
3. **歌单导入向导页**：
   - 支持切换「链接/ID 解析」与「文本批量导入」；解析与匹配期间联动看板娘 `reading` / `running` / `proud` 状态并显示实时匹配率仪表条；对未匹配曲目提供「一键重试」与「手动搜索换源」。

---

# 四、编码与交付要求

1. 严格使用 TypeScript 严格模式（`strict: true`），避免 `any` 滥用。
2. 关键服务（LRC 解析器、歌单链接识别器、曲目归一化与打分匹配算法、推荐权重计算）必须编写单元测试（Jest）。
3. 请先输出项目目录树与依赖清单（`package.json` 核心依赖），然后分模块逐步实现完整、可编译运行的代码，不要省略关键业务逻辑或用 `// TODO` 敷衍核心流程。
4. 在 `README.md` 中说明如何执行 `npx expo prebuild` 并运行 iOS / Android 开发构建，以及如何编写和导入一个自定义 JS 音源插件的示例模板。
```

---

## 第二部分：分阶段实施计划（Plan）

建议按以下 5 个里程碑推进开发，每完成一个阶段进行真机 / 模拟器验证后再进入下一阶段：

### Phase 1：工程骨架、明日方舟主题系统、数据库与插件运行时底座
- **目标**：初始化 Expo Prebuild + TypeScript 项目，落地明日方舟工业机能风 Design Tokens 与看板娘资源接入，完成 SQLite Schema 与插件底座。
- **核心产出**：
  - `src/theme/`（明日方舟冷暗色板、45° 切角 SVG 容器、瞄准角标、警示纹、等宽字体排版）
  - `assets/mascot/` & `src/mascot/`（导入 `美术/` 中 55 张 `.webp` 与 `rig.json`，实现基础看板娘状态机与首页 Lobby 布局）
  - `src/db/`（表结构初始化、CRUD 封装）
  - `src/plugins/runtime.ts`（安全插件执行容器、超时/异常隔离）与 `src/plugins/builtin/`（内置开放音源）
  - 插件管理页面（导入 URL / 本地 JS、开关与优先级调整）
- **验收标准**：启动后呈现明日方舟终端风格首页与可互动看板娘，进入搜索页可使用内置开放音源搜出真实曲目。

### Phase 2：核心播放器、LRC 歌词、离线缓存与看板娘播控联动
- **目标**：集成 `react-native-track-player` 与全屏播放器终端 UI，打通后台播控、离线缓存及看板娘听歌/贴边悬浮联动。
- **核心产出**：
  - `src/services/player/trackPlayerService.ts`（后台服务、锁屏控制、自动切源容错中间件）
  - `src/services/player/lrcParser.ts` & `cacheManager.ts`
  - 全局工业风 Mini 播控条、全屏播放器 Modal（封面 / LRC 歌词 / 看板娘陪听三视图切换、动态氛围光条、队列抽屉）
  - 可拖拽贴边看板娘组件（`edge_left/right`、`*_peek` 与触摸互动彩蛋）
- **验收标准**：锁屏与后台可正常切歌；断网可播已缓存曲目；播放/失败/摸头时看板娘状态与台词实时联动。

### Phase 3：QQ 音乐 / 酷狗音乐歌单导入与跨源匹配
- **目标**：打通外部歌单链接解析、文本兜底导入与本地曲目匹配流水线。
- **核心产出**：
  - `src/services/importer/urlParser.ts`（QQ/酷狗分享链接与短链/ID 提取）
  - `src/services/importer/textParser.ts`（文本/M3U/JSON 批量解析）
  - `src/services/importer/trackMatcher.ts`（标题归一化、相似度打分、时长校验）
  - 导入向导 UI（联动看板娘 `reading` / `running` / `proud` / `oops` 状态）与歌单详情页「手动换源」交互
- **验收标准**：输入公开 QQ/酷狗歌单链接或批量文本后，能生成本地歌单、完成跨源匹配，并支持手动修正未匹配歌曲。

### Phase 4：本地兴趣画像与个性化推荐引擎
- **目标**：实现基于用户歌单与听歌历史的推荐闭环。
- **核心产出**：
  - `src/services/recommendation/tasteProfiler.ts`（本地行为统计与权重计算）
  - `src/services/recommendation/graphClient.ts`（ListenBrainz / MusicBrainz 接入 + 可选 Last.fm 增强 + 离线降级）
  - 明日方舟 Lobby 首页「每日推荐 // DAILY SIGNAL」、「相似漫游 // DRIFT FM」与「按歌单推荐」模块
- **验收标准**：导入至少 1 张歌单后，首页能生成带清晰推荐理由且可点击即播的推荐列表。

### Phase 5：单元测试、真机调优与文档完善
- **目标**：补全核心算法单元测试，在 iOS / Android 真机验证后台保活、WebP 内存占用与动效帧率，完善自定义插件开发模板。
- **核心产出**：
  - Jest 单元测试覆盖（URL 解析、LRC 解析、曲目打分、画像权重、看板娘状态机）
  - `README.md`（原生构建指南 + 自定义 JS 音源插件开发示例）
- **验收标准**：全部单元测试通过，iOS/Android Dev 构建无报错，核心链路与看板娘交互完整闭环。
