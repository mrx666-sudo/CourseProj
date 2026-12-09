---
title: HTMLTerminal
ascii:
  text: TERMINAL
  font: block
  shadow: double
  effect: type
  color: ["#7aa2f7", "#9ece6a"]
---

# HTMLTerminal

一个编译为**单文件自包含 HTML** 的交互式终端个人网站。

## 快速上手

```bash open
ls -la
tree
cat about.md
cd projects && ls
cat projects/demo.html
```

也可以直接点击下面的文档链接（终端会自动清屏并执行 `cat`）：

- [关于我 · 可执行小组件示例 (about.md)](./about.md)
- [项目列表 (projects/overview.md)](./projects/overview.md)
- [交互式 HTML 示例页 (projects/demo.html)](./projects/demo.html)
- [快捷键速查 (notes/shortcuts.md)](./notes/shortcuts.md)

## 核心特性

| 能力 | 说明 / 示例 |
| :--- | :--- |
| 虚拟文件系统 | `mds/` 自动映射为 `~`，支持 `ls -lh`、`cd -`、`tree`、`find`、`grep`、`head`、`tail`、`wc` |
| 管道与链式命令 | `cat README.md \| grep -i dsl`、`cd projects && ls`、环境变量 `$PWD` / `$?` |
| 居中阅读与自动清屏 | `cat <md>` 自动清屏居中渲染；支持 Frontmatter `ascii` 先展示 `ascii.rest` 艺术字再展开正文 |
| 桌面动效窗口 | 拖拽标题栏、右下角缩放、最小化至底部 Dock、双击全屏、5 套主题（`theme list`） |
| 自动演示模式 | 空闲、滚动条在最底部且鼠标静止 ~2.5s 自动演练，支持 `auto` / `auto off` / `auto status`（HTML 自动 ESC） |
| HTML 自动路由 | `cat xxx.html` 自动进入全屏内联页面，`ESC` 或浏览器后退返回终端 |
| 可执行 Markdown DSL | 在 `.md` 里用几行 `ts live` / `js` 直接投射小组件（默认折叠源码），支持 `▶ run`、`✎ edit`、`reset` |

## Live 小组件 DSL 速查

| API | 用途 |
| :--- | :--- |
| `term.profile(data)` | 个人名片卡（姓名、角色、在线状态、简介、标签、外链或 `$ 命令` 按钮） |
| `term.skills([[名, 分], ...])` | 带增长动效的技能进度条 |
| `term.stats([{ label, value, hint }])` | 多列数据指标卡 |
| `term.timeline([{ time, title, subtitle, detail }])` | 经历/里程碑垂直时间线 |
| `term.cards([{ title, desc, tag, url, cmd }])` | 可点击跳转外链或触发终端命令的卡片网格 |
| `term.clock({ label, timeZone, showSeconds })` | 实时跳动时钟 |
| `term.ascii(text \| config)` | `ascii.rest` 艺术字或动态 ASCII 作品（如 `donut`、`galaxy`、`bonsai`、`aurora` 等） |
| `term.toast(msg)` / `term.banner(title, sub?)` | 桌面舞台悬浮通知或角落标语 |
| `term.fx.stars()` / `matrix()` / `confetti()` | 一行启用桌面背景星尘连线、代码雨或礼花 |
| `term.title()` / `theme()` / `css()` / `exec()` / `window.*` | 实时干预标题栏、配色、CSS、窗口动效或执行终端命令 |
