---
title: 3 · 3D 设计
ascii:
  text: 3D CAD
  font: slim
  shadow: rounded
  effect: type
  color: ["#7dcfff", "#bb9af7"]
---

# 3 · 3D 设计

- **日期**：2026-09-30
- **要点**：学习三维建模基本方法，理解尺寸约束与参数化设计思想。
- **工具**：FreeCAD、freecad-mcp、参数化建模思路

## 记录与思考

- 相比“画一次性模型”，把外形尺寸、壁厚、孔位和配合间隙抽成参数，改一个数就能联动更新整套结构。
- 后续中期项目 **TokenClawd** 的外壳便尝试了通过 `freecad-mcp` 让 AI Agent 直接驱动 FreeCAD 生成 3D 模型。

```ts live
term.cards([
  { title: '上一节 · Git 项目管理', tag: '02', desc: '2026-09-23', cmd: 'cat ~/course/02-git.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · 3D 打印', tag: '04', desc: '2026-10-14', cmd: 'cat ~/course/04-3d-print.md' },
]);
```
