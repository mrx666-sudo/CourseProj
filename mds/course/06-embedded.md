---
title: 6 · 嵌入式计算
ascii:
  text: EMBEDDED
  font: slim
  shadow: rounded
  effect: type
  color: ["#7dcfff", "#9ece6a"]
---

# 6 · 嵌入式计算

- **日期**：2026-10-28
- **要点**：微控制器基础——GPIO、串口通信、中断触发与低功耗休眠唤醒。
- **工具**：微控制器开发板、C/C++ / Arduino 生态、串口调试

## 记录与思考

- 嵌入式第一次让人直观感受到“软件里有物理”：代码里的 `0` 和 `1` 最终落到引脚电压，会受上拉电阻、接触抖动与供电能力影响。
- 软件逻辑需要考虑硬件边界（消抖、上拉、功耗状态机），硬件结构也要为接线和固件调试留出余量。

```ts live
term.cards([
  { title: '上一节 · 电子焊接', tag: '05', desc: '2026-10-21', cmd: 'cat ~/course/05-soldering.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · 中期创客项目', tag: '07', desc: '2026-11-04', cmd: 'cat ~/course/07-midterm.md' },
]);
```
