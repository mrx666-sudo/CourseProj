---
title: 9 · 激光切割
ascii:
  text: LASER CUT
  font: slim
  shadow: rounded
  effect: type
  color: ["#f7768e", "#ff9e64"]
---

# 9 · 激光切割

- **日期**：2026-11-18
- **要点**：激光切割工艺逻辑——矢量路径、功率/速度配比与切口宽度（kerf）补偿。
- **工具**：激光切割机、矢量绘图软件、试切样片

## 记录与思考

- 正式切割前先用边角料**试切**确认功率与速度组合，比盲猜参数可靠得多。
- 卡扣与插槽必须计入**切口宽度（kerf）**：激光烧蚀会吃掉一部分材料，公差补偿算准了才能严丝合缝。

```ts live
term.cards([
  { title: '上一节 · PCB 设计', tag: '08', desc: '2026-11-11', cmd: 'cat ~/course/08-pcb.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · 设计思维', tag: '10', desc: '2026-11-25', cmd: 'cat ~/course/10-design-thinking.md' },
]);
```
