# about.md

> 静态自我介绍太无聊——下面这几小段 TypeScript 会直接把个人名片、实时时钟与技能条投射到页面上。
> 点击代码块右上角 `✎ edit` 可现场改写并按 `Ctrl+Enter` 生效，输入 `reset` 一键复原。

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
term.clock({ label: 'LOCAL', timeZone: 'Asia/Shanghai' });
term.title('kkkklooooo@terminal — about.md');
term.fx.stars({ count: 48 });
```

```ts live
term.skills([
  ['TypeScript / Web', 92],
  ['Embedded / C++',   88],
  ['Systems / Rust',   80],
  ['CLI & Tooling',    90],
]);
```
