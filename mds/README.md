# Welcome to HTMLTerminal

这是一个编译为**单文件自包含 HTML** 的交互式终端个人网站。

## 快速上手

在终端里试试这些命令：

```bash
ls -la
tree
cat about.md
cd projects && ls
cat projects/demo.html
```

也可以直接点击下面的文档链接（终端会自动执行 `cat`）：

- [关于我 (about.md)](./about.md)
- [项目列表 (projects/overview.md)](./projects/overview.md)
- [交互式 HTML 示例页 (projects/demo.html)](./projects/demo.html)
- [快捷键速查 (notes/shortcuts.md)](./notes/shortcuts.md)

## 支持特性

| 能力 | 示例 |
| :--- | :--- |
| 虚拟文件系统 | `cd ~`, `cd -`, `ls -lh`, `tree`, `find -name "*.md"` |
| 管道与链式命令 | `cat README.md \| grep -i html`, `cd projects && ls` |
| Readline 交互 | `Tab` / 双击 `Tab` 补全、`Ctrl+R` 历史反查、`Ctrl+A/E/U/K/W/L/C` |
| 主题切换 | `theme list`, `theme phosphor`, `theme catppuccin` |
| 可执行 Markdown | `cat about.md` 自动运行 `ts live` 特效，支持 `▶ run` / `✎ edit` / `reset` |
| 自动演示模式 | 终端空闲 + 鼠标静止 ~2.5s 自动运行，或输入 `auto` / `auto off` |
| HTML 自动路由 | `cat projects/demo.html` 自动进入全屏展示，`ESC` 返回终端 |
