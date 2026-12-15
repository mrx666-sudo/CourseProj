---
title: About Me
ascii:
  text: ABOUT ME
  font: slim
  shadow: rounded
  effect: type
  color: ["#7aa2f7", "#bb9af7", "#7dcfff"]
---
```ts live
term.profile({
  name: '马睿欣',
  role: 'Student & Developer',
  email:"mayy00@qq.com",
  location:"西南交通大学",
  bio: '<span style="font-size: 18px; color: #94e2d5;">Interests: </span>Systems, Linux, LLMs, Agents',
  tags: ['C/C++', 'TTypeScript',"Python" ,'Rust','Go'],
  links: [
    { label: '查看所有项目', cmd: 'cd ~/projects && cat overview.md' },
    { label: '查看中期项目', cmd: 'cat ~/projects/MidTermProj/TokenClawd_Embedded_Project_Log.html' },
  ],
});
term.title('kkkklooooo@terminal — about.md');
term.fx.stars({ count: 48 });
```

```ts live
term.skills([
  ['C/C++', 80],
  ['TypeScript',   50],
  ['Python',   40],
  ['Rust & Go',    20],
]);
```
