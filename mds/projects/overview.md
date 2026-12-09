---
title: Projects
ascii:
  text: PROJECTS
  font: slim
  shadow: single
  effect: type
  color: ["#7dcfff", "#bb9af7"]
---

# Projects

这里放置项目介绍文档。你可以同时在 `mds/projects/` 里放 `.md` 文档和独立的 `.html` 演示页。

```ts live
term.cards([
  {
    title: 'HTMLTerminal',
    tag: 'ENGINE',
    desc: '单文件自包含交互式终端个人站引擎，支持可执行 Markdown 小组件与 ascii.rest。',
    cmd: 'cat ~/README.md',
  },
  {
    title: 'MidTermProj · TokenClawd',
    tag: 'HTML',
    desc: '嵌入式项目开发日志（点击自动路由至完整 HTML 页面）。',
    cmd: 'cat ~/projects/MidTermProj/TokenClawd_Embedded_Project_Log.html',
  },
  {
    title: 'Interactive HTML Demo',
    tag: 'HTML',
    desc: '内联 HTML 自动路由示例页，ESC 可返回终端。',
    cmd: 'cat ~/projects/demo.html',
  },
]);
```
