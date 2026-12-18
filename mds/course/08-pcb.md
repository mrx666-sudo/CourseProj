---
title: 8 · PCB 设计
ascii:
  text: PCB DESIGN
  font: slim
  shadow: rounded
  effect: type
  color: ["#9ece6a", "#e0af68"]
---

# 8 · PCB 设计

- **日期**：2026-11-11
- **要点**：从原理图到 PCB——元件封装、布线规则、丝印标识与打样文件输出。
- **工具**：EDA 工具（原理图 + PCB 布线）、打样制板服务

## 记录与思考

- PCB 与面包板是完全不同的思路：除了连通性，还必须规划电源/地走线、信号路径长度与过孔数量。
- **封装核对必须严格对照器件规格书尺寸图**——封装画错会导致整批打样板直接报废。

```ts live
term.cards([
  { title: '上一节 · 中期创客项目', tag: '07', desc: '2026-11-04', cmd: 'cat ~/course/07-midterm.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · 激光切割', tag: '09', desc: '2026-11-18', cmd: 'cat ~/course/09-laser-cutting.md' },
]);
```
