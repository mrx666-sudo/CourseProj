# about.md

> 静态自我介绍太无聊——不如直接运行下面这几小段 TypeScript，让它们把我的信息“投射”到页面上。
> 点击任意代码块的 `✎ edit` 可以现场改写内容并按 `Ctrl+Enter` 生效，输入 `reset` 一键复原。

```ts live
term.profile({
  name: 'kkkklooooo',
  role: 'Systems & Full-Stack Builder',
  status: 'online · building in public',
  bio: '喜欢底层系统、嵌入式、编译原理，以及把个人网页做成能跑代码的终端。',
  tags: ['TypeScript', 'C/C++', 'Rust', 'Embedded', 'CLI'],
  links: [
    { label: '查看项目', cmd: 'cd projects && ls' },
    { label: 'MidTermProj', cmd: 'cat ~/projects/MidTermProj/TokenClawd_Embedded_Project_Log.html' },
    { label: '快捷键', cmd: 'cat ~/notes/shortcuts.md' },
  ],
});
term.title('kkkklooooo@terminal — about.md');
term.fx.stars({ count: 48 });
term.toast('👋 about.md 已实时注入页面 — 试试点 ✎ edit 改改我的资料');
```

```ts live
term.skills([
  ['TypeScript / Web', 92],
  ['Embedded / C++',   88],
  ['Systems / Rust',   80],
  ['CLI & Tooling',    90],
]);
```

### 彩蛋 · 5 行代码接管整个桌面 (`▶ run`)

```ts
term.theme('phosphor');
term.window.glitch();
term.fx.matrix({ speed: 50 });
term.banner('MATRIX OVERRIDE', 'run `reset` or click ■ stop to exit');
term.fx.confetti();
```
