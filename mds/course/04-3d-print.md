---
title: 4 · 3D 打印
ascii:
  text: 3D PRINT
  font: slim
  shadow: rounded
  effect: type
  color: ["#e0af68", "#f7768e"]
---

# 4 · 3D 打印

- **日期**：2026-10-14
- **要点**：理解切片参数——打印姿态、支撑、层高、墙层数对成品精度与强度的影响。
- **工具**：切片软件、桌面 FDM 打印机、PLA 耗材

## 记录与思考

- **打印姿态**应当在建模阶段就想清楚：合理翻面让大平面贴床，往往能直接消除大面积悬空与支撑痕迹。
- 配合面的松紧不只取决于名义间隙，还受**墙层数**、首层压实度和耗材收缩率影响；切片前先检查悬垂角度和贴床面能省去大量返工。

```ts live
term.cards([
  { title: '上一节 · 3D 设计', tag: '03', desc: '2026-09-30', cmd: 'cat ~/course/03-3d-design.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · 电子焊接', tag: '05', desc: '2026-10-21', cmd: 'cat ~/course/05-soldering.md' },
]);
```
