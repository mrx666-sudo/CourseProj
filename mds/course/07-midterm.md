---
title: 7 · 中期创客项目
ascii:
  text: MIDTERM
  font: slim
  shadow: rounded
  effect: type
  color: ["#7aa2f7", "#bb9af7", "#7dcfff"]
---

# 7 · 中期创客项目

- **日期**：2026-11-04
- **要点**：从需求出发完成软硬一体实物原型——**TokenClawd** 嵌入式桌宠与 **TokenHub** 用量监控软件。
- **工具**：FreeCAD + `freecad-mcp`、3D 打印、嵌入式硬件、Go / 前端

## 记录与思考

- 针对使用 AI Agent 时缺乏统一直观的 Token 计量工具这一痛点，设计了桌面实物端 **TokenClawd** 与软件端 **TokenHub**。
- 完整跑通了外壳 AI 辅助 3D 建模打印、硬件控制联动与上位机数据流，具体详情见下方项目日志与截图。

```ts live
term.cards([
  { title: 'TokenClawd 项目日志', tag: 'HTML', desc: '完整开发日志页面', cmd: 'cat ~/projects/MidTermProj/TokenClawd_Embedded_Project_Log.html' },
  { title: '实物与软件截图', tag: 'MD', desc: '预览图片与说明', cmd: 'cat ~/projects/MidTermProj/MidTermProjPreview.md' },
  { title: '上一节 · 嵌入式计算', tag: '06', desc: '2026-10-28', cmd: 'cat ~/course/06-embedded.md' },
  { title: '课程总览', tag: 'INDEX', desc: '返回全部课程列表', cmd: 'cat ~/course/overview.md' },
  { title: '下一节 · PCB 设计', tag: '08', desc: '2026-11-11', cmd: 'cat ~/course/08-pcb.md' },
]);
```
