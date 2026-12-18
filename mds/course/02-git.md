---
title: 2 · Git 项目管理
ascii:
  text: GIT FLOW
  font: slim
  shadow: rounded
  effect: type
  color: ["#9ece6a", "#7dcfff"]
---

# 2 · Git 项目管理

- **日期**：2026-09-23
- **要点**：掌握 `init / add / commit / push`，理解“提交”是过程记录而非单纯备份。
- **工具**：Git、GitHub / Gitee、VS Code

## 记录与思考

- 把个人网站和课程项目本身作为实践对象：每次功能演进单独提交，写清“改了什么、为什么”。
- 关键经验在于**控制提交粒度**——一次 commit 只做一件事，历史才可读、可回溯。

```ts live
term.cards([
  { title: '上一节 · 什么是创客', tag: '01', desc: '2026-09-16', cmd: 'cat ~/course/01-maker.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · 3D 设计', tag: '03', desc: '2026-09-30', cmd: 'cat ~/course/03-3d-design.md' },
]);
```
