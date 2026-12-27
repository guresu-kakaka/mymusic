# 音響再生装置 〇一 · PC Desktop

基于 **Electron + React + Vite + Three.js** 构建的独立 PC 桌面端，完整延续原 App 的 6 套主题风格，交互参考电脑版 QQ 音乐，并内置参考 [Mineradio](https://github.com/XxHuberrr/Mineradio-paused) 设计的 WebGL 沉浸特效舞台。

## 快速启动与打包

```bash
cd desktop
npm install
npm run dev              # 开发模式启动（热更新 + Electron 桌面窗口）
npm run typecheck        # TypeScript 全面类型检查
npm run build            # 生产构建（dist + dist-electron）
npm run package:win      # 打包 Windows NSIS 安装包 + 绿色便携版（输出到 release/）
npm run package:portable # 仅打包 Windows 绿色便携版 .exe
```

## 核心特性

- **原 App 6 套视觉主题完整迁移**：柔雾薰衣草、初号机音响·〇一、象牙鎏金、暗夜鎏金、终末地·纸墨、终末地·夜班，支持毛玻璃通透度调节与中/日/英三语切换。
- **电脑版 QQ 音乐交互**：无边框拖拽顶栏（历史前进/后退 + 全局搜索）、左侧导航与可折叠自建/导入歌单、歌曲表双击播放 / 悬停快捷图标 / 右键上下文菜单 / 批量多选操作、底部常驻细长进度条播放栏与右侧播放队列抽屉。
- **Mineradio WebGL 特效舞台**：
  - 点击顶部/底栏「特效舞台」或在全屏播放页切换「黑胶模式 ↔ 特效舞台」，亦可用 `Ctrl+E` 一键切换。
  - Electron 内置本地 `127.0.0.1` 跨域音频代理，100% 在线多源与本地音乐均由 Web Audio API 实时 FFT 频谱驱动。
  - 4 套可实时切换场景：**粒子星云**、**流体极光**、**3D 立体歌单架**（滚轮旋转、点击 3D 封面直接切歌）、**战术频谱网格**。
  - 支持电影运镜开关、电影黑边、专辑封面动态取色、歌词位置/字号/透明度调节、低/中/高画质档位，以及 3 秒无操作自动隐藏控件的纯享模式。
- **桌面原生能力**：系统托盘最小化、全局媒体快捷键（`MediaPlayPause` / `Ctrl+Alt+P/Left/Right/L`）、独立透明置顶悬浮桌面歌词（支持拖动与点击穿透锁定）、本地音乐文件夹扫描（自动读取同名 `.lrc` 歌词）与离线音频缓存。
