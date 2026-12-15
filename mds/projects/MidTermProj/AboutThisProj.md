---
ascii:
  text: About Proj
  font: slim
  shadow: rounded
  effect: type
  color: ["#7aa2f7", "#bb9af7", "#7dcfff"]
---
# 关于灵感
- 此项目灵感完全自拟,来源于使用AI Agent时总是很难有一个直观,统一的Token计量软件
- 基于此,我们设计了TokenClawd嵌入式桌宠+显示Token用量,以及TokenHub 软件,用于实时接收第三方Agent用量数据

# 关于制作
- TokenClawd使用freecad进行3D建模并打印,作为一次AI建模的尝试,我们使用[freecad-mcp](https://github.com/neka-nat/freecad-mcp)让Agent和freecad进行交互,整个项目的3D模型均由Agent使用mcp制作
- TokenHub软件使用Go语言开发,后端70%代码手工编写,前端和一部分后端调优由Agent辅助完成.

```ts live
term.cards([{
    title: '中期项目 · TokenClawd',
    tag: 'HTML',
    desc: '嵌入式项目详细开发日志。',
    cmd: 'cat ~/projects/MidTermProj/TokenClawd_Embedded_Project_Log.html',
  },{
               title:'总览',
      tag:'md',
      desc:'项目页面',
      cmd:'cat ~/projects/overview.md'
           },{
    title:'中期项目Preview',
    tag:"md",
    desc:'实物展示',
    cmd:'cat ~/projects/MidTermProj/MidTermProjPreview.md'
  }]);
```

