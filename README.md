# Antigravity Neko Widget（反重力猫娘挂件）

一个运行在 Windows 桌面端的 **Antigravity** 悬浮猫娘伴侣插件。支持随 Antigravity 自动启停、任务完成 Q 版星光气泡提示、四角反重力贴边与倒挂彩蛋、独立呆毛/尾巴动画，以及全自定义换图与气泡台词。

## 核心特性

- **随 Antigravity 联动启停**：通过 Antigravity Plugin（MCP 启动器 + `Stop` Hook）与主程序联动，打开 Antigravity 自动启动，关闭时按设置自动退出。
- **任务完成 Q 版提示与回合消耗**：每当 Antigravity 完成一轮任务，挂件会原地蹦跳、呆毛螺旋桨旋转（支持 0~20 圈，0 为不转）、星光闪耀，并在后台异步计算小数级额度消耗差值追加到气泡与 `quota-state.json` 历史记录中。
- **多状态模式、自定义模式与嘴部封条**：支持 `idle` / `reading`（举书看）/ `drawing`（画板画画）/ `wait`（严格 `pointer-events: none` 穿透的 4 秒确认提醒）/ `done` 及自定义模式（`POST /state`），采用双层立绘交叉淡入淡出过渡并支持逐项独立开关；网络或额度异常时自动拍贴嘴部封条，恢复后自动撕除。
- **实时查额度、回合历史与低额度预警**：右键挂件或托盘查看各模型组（如 Gemini / Claude & GPT）的 5 小时与每周额度进度卡、上下文占用行与最近 50 条回合历史（行内二次确认清空）；周额度耗尽时自动抑制 5h 恢复误报，支持自定义低额度阈值（5%~50%）主动预警与提前 N 天续期撒娇气泡。依赖本机已安装并登录的官方 `agy` CLI（通过 `agy usage --json` 内存直读额度）。
- **预设音效库、分通道音量与贴边半隐藏**：内置 4 种离线 Web Audio 预设音效（`chime` / `meow` / `quack` / `bell`）并支持自选本地 `.mp3/.wav/.ogg/.m4a` 音频与试听；总音量下支持触摸、完成、确认与额度提醒三路独立音量；智能模式下支持贴边半隐藏探头（切后台退缩 60% 露猫耳，悬停弹回）。
- **独立分层部件动画与陪伴互动**：默认形象拆分为身体、独立呆毛与独立尾巴图层，支持分区触摸（摸头/戳脸/碰尾巴）、鼠标悬停轻轻歪头、待机伸懒腰/打盹微动、连点 5 次螺旋桨呆毛彩蛋，所有互动开关均可单独关闭。
- **四角反重力磁力贴边**：
  - 拖过屏幕左右中线自动水平镜像转身；
  - 头顶触碰屏幕上边缘（`<= 12px`）自动倒挂吸附并触发专属倒挂台词；
  - 松手距边缘可配置吸附距离 `0~96px`（默认 `36px`，设为 `0` 关闭吸附），支持自由调整大小（`50px ~ 500px`）。
- **通用 Harness 适配层与能力降级**：内置 `antigravity`（默认）与零假设 `generic` 两套适配器预设，通过 `环境变量 > config.json > 预设默认值` 控制端口、鉴权模式（`X-Neko-Key`）、窗口追踪、自动启停、额度监测与子会话过滤；缺省宿主能力时自动隐藏对应模块并降级为始终置顶与扁平会话跟踪，不影响核心动画、`customModes` 与 `POST /state`。详见 [通用 Harness 接入协议规范](docs/HARNESS_PROTOCOL.md) 与 [最小桥接脚本示例](examples/generic-bridge.js)。
- **智能置顶避让**：支持「仅跟随 Antigravity 置顶（智能模式）」与「始终置顶」，切换全屏游戏或最小化 Antigravity 时自动避让并暂停动画。
- **气泡随心调**：气泡高度受窗口高度约束，内容过多时内部滚动，不裁切顶部；鼠标悬停任意气泡会暂停自动关闭，移开后按剩余时间继续；气泡停留时间可设为 `0` 秒常驻（点击气泡仍可立即关闭）。
- **全自定义配置**：右键挂件或系统托盘打开快捷菜单并进入「设置」，支持更换待机/完成立绘、增删台词与配图/GIF、顺序/随机播放、挂件不透明度、气泡缩放与字号缩放、音效开关与音量、跟随模式、额度轮询开关、续期提醒等。
- **气泡占位符**：普通气泡文本支持 `{5h}`、`{weekly}`、`{5h_reset}`、`{weekly_reset}`、`{time}`，分别显示当前分组 5 小时额度百分比、每周额度百分比、5 小时重置倒计时、每周重置倒计时与当前时间（HH:MM）；无数据时显示 `--`。
- **节假日与时段问候**：内置公历与农历常见节假日、深夜护肝、早安、午饭、下午茶、周末及久别重逢彩蛋台词。

## 运行环境

- Windows 10 / Windows 11（64 位）
- [Node.js](https://nodejs.org/) 18+
- Windows 自带 `.NET Framework 4.x`（用于一键编译 `win-tracker.exe`、`notify-done.exe` 与无黑框启动器，无需额外安装 SDK）
- 本机已安装并登录官方 `agy` CLI（额度查询功能依赖）

## 快速安装

在项目目录中打开 PowerShell 运行一键安装脚本：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

安装脚本会自动完成以下工作：
1. 准备共享精简版 Electron 运行时（提取至 `%LOCALAPPDATA%\agy-electron-runtime\dist`，自动剔除多余语言包与协议文件、启用 Windows LZX 二进制压缩并清理项目内臃肿的 `node_modules`，使项目目录保持在 ~3.6 MB）；
2. 调用系统内置 `csc.exe` 编译原生窗口追踪器、任务完成 Hook 程序与无黑框双击启动器；
3. 将插件注册到 Antigravity 的插件配置目录 `%USERPROFILE%\.gemini\config\plugins\agy-neko-widget\` 并自动写入当前目录路径。

安装完成后，重启 Antigravity 并在插件管理页确认 `agy-neko-widget` 已启用即可。也可以直接双击根目录生成的 `Antigravity猫娘挂件.exe` 独立体验。

> 如需使用国内 Electron 下载镜像，可在安装前执行：
> ```powershell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> ```

## 卸载插件

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

卸载脚本会停止当前运行的挂件并移除 `%USERPROFILE%\.gemini\config\plugins\agy-neko-widget\`，本地项目源码及个人 `config.json` / `user-assets/` 会保留。

## 交互说明

- **左键单击**：戳猫娘触发对话气泡、粒子特效与部件微动；连续快速点击 5 次触发连点彩蛋。
- **左键拖拽**：任意拖动挂件位置；拖到左右边缘自动转身，顶到屏幕上边缘自动倒挂贴边。
- **右键单击挂件**：打开快捷菜单（查看实时额度、设置面板、试转呆毛、测试任务完成提示、切换跟随/置顶模式、重置位置、退出）。
- **系统托盘图标**：支持查看实时额度、测试任务完成提示、打开设置、切换跟随模式、重置位置与退出挂件。
- **点击气泡**：立即关闭当前气泡。
- **鼠标悬停气泡**：暂停气泡自动关闭计时，移开后按剩余时间恢复；停留时间设为 `0` 秒时气泡常驻直至点击关闭。

## 设置面板一览

- **外观与跟随**：挂件大小（`50~500px`）、挂件不透明度（`0.35~1.00`）、气泡缩放（`0.65~1.60`）、气泡字号缩放（`0.75~1.60`）、贴边吸附距离（`0~96px`，默认 `36px`，`0` 为关闭）、呆毛圈数与转速、随宿主自动退出、跟随位置、置顶模式（智能/始终）。
- **陪伴互动与气泡音效**：分区触摸、鼠标歪头、待机微动独立开关；气泡模式（顺序/随机相邻不重复）、气泡停留时间（秒，`0` 为常驻，预设 常驻/5/8/15/30 秒）、总音量与触摸/完成/提醒三路分通道音量。
- **额度与续期**：额度定时轮询开关、续期提醒日期、提前提醒天数（1~14 天，留空日期则关闭提醒）。
- **对话气泡列表**：增删台词与配图/GIF，支持上移/下移/删除；详情见界面内占位符提示。

## 数据与隐私

- 个人配置 `config.json` 与自定义图片目录 `user-assets/` 已在 `.gitignore` 中忽略，不会纳入开源仓库。
- 项目源码中不包含个人路径、个人专属台词或本地插画；安装后由你自行在设置面板中配置。

## 目录结构

```text
agy-neko-widget-oss/
├── main.js                # Electron 主进程（透明悬浮窗、窗口追踪、本地通知服务、托盘）
├── adapter.js             # 通用 Harness 适配层与能力降级解析（antigravity / generic）
├── preload.js             # 安全 IPC 桥接
├── quota-service.js       # 额度读取与代理兜底（直调 agy usage --json）
├── renderer/              # 挂件渲染层与设置面板
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── settings.html
├── native/                # C# 原生辅助程序源码
│   ├── hook-data.cs       # Hook 公共 JSON 解析与 X-Neko-Key 鉴权上报
│   ├── notify-state.cs    # 工具状态通知 Hook
│   ├── notify-done.cs     # Stop Hook 完成通知程序
│   ├── win-tracker.cs     # 宿主窗口位置与焦点追踪（支持多进程名）
│   └── launcher.cs        # 无控制台黑框双击启动器
├── docs/
│   └── HARNESS_PROTOCOL.md # 通用 Harness 接入协议规范
├── examples/
│   └── generic-bridge.js  # 零依赖通用事件桥接示例脚本
├── tests/
│   ├── main.cjs           # 主进程逻辑、鉴权、多会话与通用降级单元测试
│   └── ui.cjs             # Playwright UI 交互与布局测试
├── plugin/                # Antigravity 插件模板
│   ├── plugin.json
│   ├── mcp_config.json
│   ├── hooks.json
│   ├── mcp-launcher.mjs
│   └── assets/logo.png
├── assets/                # 默认猫娘立绘与分层部件
├── install.ps1            # 一键安装与编译脚本
├── uninstall.ps1          # 插件卸载脚本
└── LICENSE                # MIT License
```

## 开源协议与声明

- 本项目为非官方第三方开源插件，与 Google 及 Antigravity 官方无关。
- 本项目源码及内置默认猫娘立绘素材（项目原创，AI 辅助绘制并手工分层）均基于 [MIT License](./LICENSE) 开源。
