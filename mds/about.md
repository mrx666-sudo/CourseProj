# About Me

> 欢迎来到我的交互式终端主页。这份 `about.md` 不只是静态文档——里面的 **TypeScript 代码块可以直接运行并实时干预界面**；开发模式下保存文件即可无刷新热重载执行。

## Whoami

- **Role**: Systems & Full-Stack Builder / 热爱编译原理、底层系统与有灵魂的交互工具
- **Stack**: `TypeScript` · `Rust` · `C/C++` · `Go` · `Python` · `Embedded`
- **Philosophy**: 极简、自包含、把工具做成艺术品

## Live Lab · 桌面交互粒子舞台 (`ts live`)

下面的 `ts live` 代码块会在 `cat about.md` 时**自动执行**，直接在浮动终端窗口背后挂载一层跟随鼠标的星尘连线画布，并在下方生成一组界面干预按钮。点右上角 `■ stop` 或输入 `reset` 可一键还原；点 `✎ edit` 可现场改代码按 `Ctrl+Enter` 热运行！

```ts live
interface Star {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

const stage = term.stage.canvas({ zIndex: 2 });
const { ctx } = stage;
const stars: Star[] = [];
const COUNT = 56;
const mouse = { x: -9999, y: -9999 };

const spawn = (w: number, h: number) => {
  stars.length = 0;
  for (let i = 0; i < COUNT; i++) {
    stars.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.55,
      vy: (Math.random() - 0.5) * 0.55,
      r: Math.random() * 1.6 + 0.8,
    });
  }
};

const { width: initW, height: initH } = stage.getSize();
spawn(initW, initH);
stage.onResize((w, h) => spawn(w, h));

term.on(window, 'mousemove', (ev) => {
  const e = ev as MouseEvent;
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});

const burst = () => {
  const { width, height } = stage.getSize();
  for (const s of stars) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.4 + Math.random() * 3.2;
    s.x = width / 2;
    s.y = height / 2;
    s.vx = Math.cos(angle) * speed;
    s.vy = Math.sin(angle) * speed;
  }
  term.window.pulse();
};

term.raf(() => {
  const { width, height } = stage.getSize();
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7aa2f7';
  ctx.clearRect(0, 0, width, height);

  for (let i = 0; i < stars.length; i++) {
    const a = stars[i];
    a.x += a.vx;
    a.y += a.vy;
    a.vx *= 0.992;
    a.vy *= 0.992;
    if (Math.abs(a.vx) < 0.25) a.vx += (Math.random() - 0.5) * 0.08;
    if (Math.abs(a.vy) < 0.25) a.vy += (Math.random() - 0.5) * 0.08;

    if (a.x < 0 || a.x > width) a.vx *= -1;
    if (a.y < 0 || a.y > height) a.vy *= -1;

    // Gentle attraction near cursor
    const mdx = mouse.x - a.x;
    const mdy = mouse.y - a.y;
    const mdist = Math.hypot(mdx, mdy);
    if (mdist < 160 && mdist > 8) {
      a.x += (mdx / mdist) * 0.55;
      a.y += (mdy / mdist) * 0.55;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = (1 - mdist / 160) * 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(mouse.x, mouse.y);
      ctx.stroke();
    }

    for (let j = i + 1; j < stars.length; j++) {
      const b = stars[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist < 115) {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = (1 - dist / 115) * 0.22;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
});

// Mount an interactive mini control bar directly inside about.md
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';
const mkBtn = (label: string, fn: () => void) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.style.cssText =
    'padding:4px 10px;border-radius:5px;border:1px solid var(--border);background:var(--bg);color:var(--fg-bright);font:12px monospace;cursor:pointer;';
  btn.addEventListener('click', fn);
  return btn;
};

let themeIdx = 0;
bar.append(
  mkBtn('⚡ Glitch Window', () => term.window.glitch()),
  mkBtn('💥 Burst Stars', burst),
  mkBtn('🎨 Next Theme', () => {
    themeIdx = (themeIdx + 1) % term.themes.length;
    term.theme(term.themes[themeIdx]);
  }),
  mkBtn('↺ Reset UI', () => void term.exec('reset')),
);
mount.appendChild(bar);

console.log(`Live starfield mounted (${COUNT} nodes) — move cursor or click controls above.`);
```

## Playground · 手动注入界面特效 (`▶ run` / `✎ edit`)

点击 **`▶ run`** 立刻对当前终端窗口注入赛博故障风、临时改写标题栏并覆写霓虹边框 CSS；也可以点 **`✎ edit`** 随意改动数值再按 `Ctrl+Enter` 试玩：

```ts
const title: string = '⚡ HACKED BY about.md';
term.title(title);
term.window.glitch();
term.window.shake();
term.css(`
  .term-window {
    border-color: var(--cyan) !important;
    box-shadow: 0 0 50px -8px var(--cyan), 0 28px 80px rgba(0,0,0,0.6) !important;
  }
`);
console.log('Applied live neon border & title:', title);
return 'Click "■ stop" or run `reset` to restore.';
```

---

继续浏览：[README.md](./README.md) · [项目列表 (projects/overview.md)](./projects/overview.md) · [快捷键速查 (notes/shortcuts.md)](./notes/shortcuts.md)
