# HTMLTerminal

一个基于 **Vanilla TypeScript + Vite** 的单文件自包含交互式终端个人网站引擎。所有位于 `mds/` 目录下的 Markdown 与 HTML 内容会在构建期打包进唯一的 `dist/index.html`，无需后端，支持静态托管或本地直接双击打开。

## 核心特性

- **单文件自包含构建**：通过 `vite-plugin-singlefile` 将 JS、CSS、预编译 Markdown、本地相对路径图片（Base64 内联）和嵌入式 HTML 全部打包为单个 `dist/index.html`。
- **虚拟文件系统 (VFS)**：`mds/` 目录自动映射为根目录 `~`，支持相对/绝对路径（`~`、`.`、`..`、`/`、`cd -`）及 Tab / 双击 Tab 自动补全。
- **高拟真 Shell 与 Readline**：
  - 支持管道 `|`、链式控制 `&&` / `||` / `;`、引号/转义、环境变量 `$PWD` / `$USER` / `$?`。
  - 完整 Readline 快捷键：`Ctrl+A/E`、`Alt+B/F`、`Ctrl+U/K/W/Y`、`Ctrl+L`、`Ctrl+C`、`Ctrl+R` 历史反向搜索、`↑/↓` 历史翻阅。
  - 内置命令：`ls`、`cd`、`pwd`、`cat`、`open`、`tree`、`find`、`grep`、`head`、`tail`、`wc`、`echo`、`clear`、`history`、`theme`、`auto`、`reset`、`help`、`whoami`、`hostname`、`uname`、`date`、`env`、`which`。
- **居中阅读 + 自动清屏 + `ascii.rest` 开场艺术字**：
  - `cat <file.md>` 在交互模式下会自动先执行 `clear`，再以居中卡片排版渲染文档（管道或 `--raw` / `-n` 仍输出纯文本）。
  - 支持在 `.md` 顶部 YAML Frontmatter 声明 `ascii` 效果，`cat` 时先播放 `ascii.rest` 艺术字（或动态 ASCII 场景），随后再展开渲染 Markdown 正文（任意按键可立即跳过等待）。
- **HTML 自动路由**：`cat xxx.html` 自动以 `#/view/<path>` Hash 路由切换至全屏内联预览，`ESC`、返回按钮或浏览器后退均可无缝回到终端。
- **桌面级动效浮动窗口**：玻璃拟态窗口、主题联动氛围背景、5 套内置配色（`tokyo-night` / `catppuccin` / `gruvbox` / `dracula` / `phosphor`）、标题栏拖拽、右下角缩放、最小化收纳至底部 Dock、双击标题栏最大化。
- **打字机与自动演示模式 (`AutoPilot`)**：开机 MOTD 打字机输出；终端空闲、滚动条位于最底部且鼠标静止 ~2.5s（或输入 `auto`）自动演练随机敲入 → 停顿 ~0.5s → 删除（2–3 次）→ 执行一条 → 每 ~5s 循环，打开 `.html` 后约 5s 自动 `ESC` 退出；任意真实交互立即礼让接管。
- **可执行 Markdown & 小组件 DSL + 无刷新 HMR**：
  - `mds/*.md` 中的 `ts` / `js` 代码块在构建期经 Vite 内置 `esbuild` 预编译（零运行时编译器体积），支持行内 `▶ run` / `■ stop` / `✎ edit`（`Ctrl+Enter` 即时运行）。
  - `pnpm dev` 下修改 `mds/` 文件走自定义 HMR（`vfs:update`），不刷新页面、不丢失历史，就地热替换文档并自动清理旧副作用后重跑代码块。

---

## 快速开始

```bash
pnpm install
pnpm dev      # 本地开发（修改 mds/ 实时热重载）
pnpm build    # 类型检查 + 编译单文件 dist/index.html
```

---

## Live 小组件 DSL 文档

在 `mds/` 下任意 `.md` 文件中编写代码块即可调用内置的 `term`、`mount`、`console`、`onCleanup`：

### 1. 代码块标记规则

| 标记 | 行为 |
| :--- | :--- |
| ```` ```ts ```` / ```` ```js ```` | 可运行，默认折叠（点击头部条展开），头部显示 `▶ run` / `✎ edit` / `copy` |
| ```` ```ts live ```` / ```` ```js live ````（或 `auto`） | 自动运行且代码默认折叠，直接展示渲染出的小组件，点击头部可展开查看/编辑源码 |
| ```` ```ts open ```` / ```` ```bash open ```` | 强制默认展开显示源码（所有代码块默认均为折叠态） |
| ```` ```ts static ````（或 `norun`） | 纯静态展示，不显示运行按钮 |

### 2. 小组件 API（直接渲染到代码块下方 `mount` 区）

#### `term.profile(data)` — 个人名片卡
```ts live
term.profile({
  name: 'Your Name',
  role: 'Systems & Full-Stack Builder',
  status: 'online · building in public',
  location: 'Shanghai',
  bio: '一句话个人简介',
  tags: ['TypeScript', 'Rust', 'Embedded'],
  links: [
    { label: 'GitHub', url: 'https://github.com/yourname' }, // 外链
    { label: 'Projects', cmd: 'cd projects && ls' },         // 点击执行终端命令
  ],
});
```

#### `term.skills(items)` — 动态技能条
```ts live
term.skills([
  ['TypeScript / Web', 92],
  ['Embedded / C++',   88],
  ['Systems / Rust',   80],
]);
```

#### `term.stats(items)` — 数据指标卡网格
```ts live
term.stats([
  { label: 'Projects', value: '12+', hint: 'open source' },
  { label: 'Commits',  value: 840,   hint: 'this year' },
  { label: 'Focus',    value: 'CLI', hint: 'single-file' },
]);
```

#### `term.timeline(items)` — 经历 / 里程碑时间线
```ts live
term.timeline([
  {
    time: '2025 — Now',
    title: 'HTMLTerminal',
    subtitle: 'Creator',
    detail: 'Single-file interactive terminal portfolio engine.',
  },
  {
    time: '2024',
    title: 'Embedded Project',
    subtitle: 'Systems',
    detail: 'Hardware & firmware exploration.',
  },
]);
```

#### `term.cards(items)` — 项目 / 快捷导航卡片网格
```ts live
term.cards([
  {
    title: 'MidTermProj',
    tag: 'HTML',
    desc: '嵌入式项目日志（点击直接路由进入）',
    cmd: 'cat ~/projects/MidTermProj/TokenClawd_Embedded_Project_Log.html',
  },
  {
    title: 'Shortcuts',
    tag: 'MD',
    desc: '查看所有 Readline 快捷键',
    cmd: 'cat ~/notes/shortcuts.md',
  },
]);
```

#### `term.clock(opts?)` — 实时跳动时钟
```ts live
term.clock({
  label: 'LOCAL',          // 默认 'LOCAL TIME'
  timeZone: 'Asia/Shanghai',
  showSeconds: true,
});
```

#### `term.ascii(text | config)` — `ascii.rest` 艺术字与动态 ASCII 小组件
```ts live
// 方式一：艺术字 Banner（支持 block / slim / tall / bold / round / wide / mixed / italic 字体）
term.ascii({
  text: 'HELLO',
  font: 'slim',
  shadow: 'rounded',       // double | single | heavy | rounded | ascii | none
  effect: 'glint',         // glint | type | still
  color: ['#7aa2f7', '#bb9af7', '#7dcfff'],
});

// 方式二：内置动态 ASCII 场景（donut / cube / galaxy / black-hole / matrix-rain / aurora / bonsai / campfire / cat / coffee / digital-clock / dna-helix / earth / fireflies / synthwave）
term.ascii({ piece: 'donut', fps: 24 });
```

### 3. Markdown Frontmatter `meta` 支持（`cat` 开场 ASCII 艺术字）

在任意 `.md` 文件顶部添加 YAML Frontmatter，执行 `cat` 时会自动清屏、先渲染 `ascii.rest` 效果，再展开居中 Markdown 正文：

```markdown
---
title: About Me
ascii:
  text: ABOUT ME
  font: slim               # block | slim | tall | bold | round | wide | mixed | italic
  shadow: rounded          # double | single | heavy | rounded | ascii | none
  effect: type             # type（逐字打出）| glint（扫光）| still
  speed: 1.25
  color: ["#7aa2f7", "#bb9af7", "#7dcfff"]
  delay: 900               # 可选：展开正文前等待毫秒数（默认按打字时长自动计算）
---
```

也支持扁平简写（`ascii: HELLO` + `asciiFont` / `asciiShadow` / `asciiEffect` / `asciiColor`）或动态场景（`ascii: { piece: donut }`）。

### 4. 界面干预、背景特效与生命周期 API

| API | 说明 |
| :--- | :--- |
| `term.toast(message, durationMs?)` | 桌面顶部弹出悬浮通知胶囊（默认 3400ms） |
| `term.banner(headline, subtitle?)` | 桌面背景左上角投射氛围标语 |
| `term.title(text)` | 临时改写浮动窗口标题栏文字（停止/重置自动还原） |
| `term.theme(name)` / `term.themes` | 切换配色主题或获取主题列表 |
| `term.css(cssText)` | 动态注入 `<style>` 样式（停止/重载/reset 自动卸载） |
| `term.exec(command)` | 以编程方式执行任意终端命令 |
| `term.print(text)` / `term.html(html)` | 直接向终端输出流追加内容 |
| `term.window.glitch() / shake() / pulse()` | 触发窗口故障风、轻震或光环脉冲动效 |
| `term.window.maximize() / restore() / reset()` | 控制窗口最大化、还原或重置位置大小 |
| `term.fx.stars({ count?, interactive? })` | 桌面背景星尘连线粒子（自动适配主题色） |
| `term.fx.matrix({ speed?, opacity? })` | 桌面背景 Matrix 代码雨 |
| `term.fx.confetti({ count? })` | 全屏彩带礼花特效 |
| `term.stage.canvas({ zIndex? })` | 获取全屏 HiDPI 2D `<canvas>` 画布进行自定义绘制 |
| `term.stage.overlay({ zIndex? })` | 在桌面舞台挂载自定义 DOM 浮层 |
| `term.raf(fn)` / `interval(fn, ms)` / `timeout(fn, ms)` / `on(target, ev, fn)` | 受托管的动画帧、定时器与事件监听（停止/HMR/`reset` 自动回收，杜绝泄漏） |
| `mount` / `console` / `onCleanup(fn)` | 代码块专属挂载节点、行内输出控制台、自定义清理回调 |

> 在终端输入 `reset` 可随时一键停止所有运行中的代码块并恢复默认界面与窗口状态。
