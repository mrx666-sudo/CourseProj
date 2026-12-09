import { BUILTIN_ASCII_PIECES, mountAsciiArt } from './ascii-art';
import type { AsciiMetaConfig } from './types';

export interface SandboxHostHooks {
  execCommand: (cmd: string) => Promise<void>;
  setTheme: (theme: string) => boolean;
  getThemes: () => string[];
  printLine: (text: string, className?: string) => void;
  printHtml: (html: string, className?: string) => void;
  setTitleOverride: (title: string | null) => void;
  triggerWindowFx: (fx: 'shake' | 'glitch' | 'pulse') => void;
  maximizeWindow: () => void;
  restoreWindow: () => void;
  resetWindow: () => void;
}

export interface StageCanvasHandle {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  getSize: () => { width: number; height: number };
  onResize: (cb: (width: number, height: number) => void) => void;
}

export interface ProfileLink {
  label: string;
  url?: string;
  cmd?: string;
}

export interface ProfileData {
  name: string;
  role?: string;
  bio?: string;
  status?: string;
  location?: string;
  tags?: string[];
  links?: ProfileLink[];
}

export interface StatItem {
  label: string;
  value: string | number;
  hint?: string;
}

export interface TimelineItem {
  time: string;
  title: string;
  subtitle?: string;
  detail?: string;
}

export interface CardItem {
  title: string;
  desc?: string;
  tag?: string;
  url?: string;
  cmd?: string;
}

export interface ClockOptions {
  label?: string;
  timeZone?: string;
  showSeconds?: boolean;
}

export interface TermBlockApi {
  exec: (cmd: string) => Promise<void>;
  theme: (name: string) => boolean;
  themes: string[];
  print: (text: string) => void;
  html: (html: string) => void;
  title: (text: string) => void;
  css: (cssText: string) => HTMLStyleElement;
  toast: (message: string, durationMs?: number) => void;
  banner: (headline: string, subtitle?: string) => void;
  profile: (data: ProfileData) => HTMLElement;
  skills: (items: Array<[string, number]>) => HTMLElement;
  stats: (items: StatItem[]) => HTMLElement;
  timeline: (items: TimelineItem[]) => HTMLElement;
  cards: (items: CardItem[]) => HTMLElement;
  clock: (opts?: ClockOptions) => HTMLElement;
  ascii: (input: string | AsciiMetaConfig) => HTMLElement;
  asciiPieces: readonly string[];
  window: {
    shake: () => void;
    glitch: () => void;
    pulse: () => void;
    maximize: () => void;
    restore: () => void;
    reset: () => void;
  };
  stage: {
    canvas: (opts?: { zIndex?: number }) => StageCanvasHandle;
    overlay: (opts?: { zIndex?: number }) => HTMLDivElement;
  };
  fx: {
    stars: (opts?: { count?: number; interactive?: boolean }) => void;
    matrix: (opts?: { speed?: number; opacity?: number }) => void;
    confetti: (opts?: { count?: number }) => void;
  };
  interval: (fn: () => void, ms: number) => number;
  timeout: (fn: () => void, ms: number) => number;
  raf: (fn: (time: number) => void) => () => void;
  on: <K extends keyof WindowEventMap>(
    target: EventTarget,
    event: K | string,
    handler: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => void;
}

interface ActiveRun {
  runId: number;
  cleanups: Array<() => void>;
  hasPersistentResources: boolean;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (...values: unknown[]) => Promise<unknown>;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function decodeBase64Utf8(b64: string): string {
  if (!b64) return '';
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Lightweight best-effort TypeScript syntax stripper used ONLY when a visitor
 * edits a `ts` block live in the browser (unmodified `ts` blocks run exact
 * build-time esbuild output).
 */
function stripSimpleTypeScript(code: string): string {
  return code
    .replace(/^\s*(?:export\s+)?interface\s+\w+(?:<[^>]*>)?\s*\{[\s\S]*?^\s*\}\s*$/gm, '')
    .replace(/^\s*(?:export\s+)?type\s+\w+(?:<[^>]*>)?\s*=\s*[^;]+;\s*$/gm, '')
    .replace(/\s+as\s+[A-Za-z_][\w.<>[\]|&\s]*(?=[;,\)\]\}\n])/g, '')
    .replace(
      /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*[A-Za-z_][\w.<>[\]|&\s]*(?=\s*[=;,\)])/g,
      '$1 $2',
    )
    .replace(
      /([(,]\s*[A-Za-z_$][\w$]*\??)\s*:\s*[A-Za-z_][\w.<>[\]|&\s]*(?=\s*[,)=])/g,
      '$1',
    )
    .replace(/\)\s*:\s*[A-Za-z_][\w.<>[\]|&\s]*(?=\s*(?:\{|=>))/g, ')');
}

function formatLogArg(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === 'undefined') return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export class SandboxRunner {
  private readonly host: SandboxHostHooks;
  private readonly activeRuns = new Map<HTMLElement, ActiveRun>();
  private readonly stageEl: HTMLElement;
  private runSeq = 0;

  constructor(host: SandboxHostHooks) {
    this.host = host;
    this.stageEl = document.getElementById('app') ?? document.body;
  }

  getActiveCount(): number {
    return this.activeRuns.size;
  }

  hydrateArticle(articleEl: HTMLElement): void {
    const liveBlocks = articleEl.querySelectorAll<HTMLElement>('.md-code-block[data-live="true"]');
    liveBlocks.forEach((block) => {
      void this.runBlock(block);
    });
  }

  cleanupArticle(articleEl: HTMLElement): void {
    const blocks = articleEl.querySelectorAll<HTMLElement>('.md-code-block.is-runnable');
    blocks.forEach((block) => this.stopBlock(block));
  }

  stopAll(): number {
    const count = this.activeRuns.size;
    for (const block of Array.from(this.activeRuns.keys())) {
      this.stopBlock(block);
    }
    this.host.setTitleOverride(null);
    return count;
  }

  isRunning(blockEl: HTMLElement): boolean {
    return this.activeRuns.has(blockEl);
  }

  getRunningBlockIndices(articleEl: HTMLElement): Set<number> {
    const indices = new Set<number>();
    const blocks = articleEl.querySelectorAll<HTMLElement>('.md-code-block.is-runnable');
    blocks.forEach((block, idx) => {
      if (this.activeRuns.has(block)) {
        indices.add(idx);
      }
    });
    return indices;
  }

  hydrateAfterHmr(articleEl: HTMLElement, previouslyRunningIndices: Set<number>): void {
    const blocks = articleEl.querySelectorAll<HTMLElement>('.md-code-block.is-runnable');
    blocks.forEach((block, idx) => {
      if (block.getAttribute('data-live') === 'true' || previouslyRunningIndices.has(idx)) {
        void this.runBlock(block);
      }
    });
  }

  toggleEdit(blockEl: HTMLElement): void {
    const pre = blockEl.querySelector<HTMLElement>('.md-pre');
    const editBtn = blockEl.querySelector<HTMLButtonElement>('button[data-action="edit"]');
    if (!pre || !editBtn) return;

    const existingEditor = blockEl.querySelector<HTMLTextAreaElement>('.md-code-editor');
    if (existingEditor) {
      blockEl.dataset.editedSource = existingEditor.value;
      const codeEl = pre.querySelector('code');
      if (codeEl) {
        codeEl.textContent = existingEditor.value;
      }
      existingEditor.remove();
      pre.hidden = false;
      editBtn.textContent = '✎ edit';
      editBtn.classList.remove('is-active');
      return;
    }

    const currentSource =
      blockEl.dataset.editedSource ?? decodeBase64Utf8(blockEl.getAttribute('data-raw-b64') ?? '');

    const textarea = document.createElement('textarea');
    textarea.className = 'md-code-editor';
    textarea.value = currentSource;
    textarea.spellcheck = false;
    textarea.setAttribute('aria-label', 'Edit code block');
    const lineCount = Math.max(3, Math.min(24, currentSource.split('\n').length + 1));
    textarea.rows = lineCount;

    textarea.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        blockEl.dataset.editedSource = textarea.value;
        void this.runBlock(blockEl);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.slice(0, start) + '  ' + textarea.value.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      }
    });

    textarea.addEventListener('input', () => {
      blockEl.dataset.editedSource = textarea.value;
    });

    // Automatically expand code block when entering inline edit mode
    blockEl.classList.remove('is-collapsed');
    const header = blockEl.querySelector<HTMLElement>('.md-code-header');
    header?.setAttribute('aria-expanded', 'true');

    pre.hidden = true;
    pre.insertAdjacentElement('afterend', textarea);
    editBtn.textContent = '✓ done';
    editBtn.classList.add('is-active');
    textarea.focus();
  }

  stopBlock(blockEl: HTMLElement): void {
    const active = this.activeRuns.get(blockEl);
    if (active) {
      this.activeRuns.delete(blockEl);
      for (let i = active.cleanups.length - 1; i >= 0; i--) {
        try {
          active.cleanups[i]();
        } catch {
          // Ignore cleanup errors
        }
      }
    }

    blockEl.classList.remove('is-running');
    const stopBtn = blockEl.querySelector<HTMLButtonElement>('button[data-action="stop"]');
    const runBtn = blockEl.querySelector<HTMLButtonElement>('button[data-action="run"]');
    if (stopBtn) stopBtn.hidden = true;
    if (runBtn) runBtn.textContent = '▶ run';

    const mountEl = blockEl.querySelector<HTMLElement>('.md-run-mount');
    if (mountEl) {
      mountEl.innerHTML = '';
      mountEl.hidden = true;
    }
  }

  async runBlock(blockEl: HTMLElement): Promise<void> {
    this.stopBlock(blockEl);

    const outputEl = blockEl.querySelector<HTMLElement>('.md-run-output');
    const mountEl = blockEl.querySelector<HTMLElement>('.md-run-mount');
    const stopBtn = blockEl.querySelector<HTMLButtonElement>('button[data-action="stop"]');
    const runBtn = blockEl.querySelector<HTMLButtonElement>('button[data-action="run"]');
    if (!outputEl || !mountEl) return;

    outputEl.innerHTML = '';
    outputEl.hidden = true;
    mountEl.innerHTML = '';
    mountEl.hidden = true;

    const lang = blockEl.getAttribute('data-runnable') ?? 'js';
    const editor = blockEl.querySelector<HTMLTextAreaElement>('.md-code-editor');
    const editedSource = editor ? editor.value : blockEl.dataset.editedSource;

    let jsCode: string;
    if (editedSource !== undefined) {
      jsCode = lang === 'ts' ? stripSimpleTypeScript(editedSource) : editedSource;
    } else {
      const compileError = blockEl.getAttribute('data-compile-error');
      if (compileError) {
        this.appendOutputLine(outputEl, `CompileError: ${compileError}`, 'error');
        return;
      }
      jsCode = decodeBase64Utf8(blockEl.getAttribute('data-compiled-b64') ?? '');
    }

    const runId = ++this.runSeq;
    const run: ActiveRun = {
      runId,
      cleanups: [],
      hasPersistentResources: false,
    };
    this.activeRuns.set(blockEl, run);
    blockEl.classList.add('is-running');
    if (stopBtn) stopBtn.hidden = false;
    if (runBtn) runBtn.textContent = '↺ rerun';

    const isCurrent = () => this.activeRuns.get(blockEl)?.runId === runId;

    const registerCleanup = (fn: () => void, persistent = true) => {
      if (!isCurrent()) {
        try {
          fn();
        } catch {
          // ignore
        }
        return;
      }
      run.cleanups.push(fn);
      if (persistent) {
        run.hasPersistentResources = true;
      }
    };

    const sandboxConsole = {
      log: (...args: unknown[]) => {
        if (!isCurrent()) return;
        this.appendOutputLine(outputEl, args.map(formatLogArg).join(' '), 'log');
      },
      info: (...args: unknown[]) => {
        if (!isCurrent()) return;
        this.appendOutputLine(outputEl, args.map(formatLogArg).join(' '), 'info');
      },
      warn: (...args: unknown[]) => {
        if (!isCurrent()) return;
        this.appendOutputLine(outputEl, args.map(formatLogArg).join(' '), 'warn');
      },
      error: (...args: unknown[]) => {
        if (!isCurrent()) return;
        this.appendOutputLine(outputEl, args.map(formatLogArg).join(' '), 'error');
      },
      clear: () => {
        if (!isCurrent()) return;
        outputEl.innerHTML = '';
        outputEl.hidden = true;
      },
    };

    const createCanvas = (opts: { zIndex?: number } = {}): StageCanvasHandle => {
      const canvas = document.createElement('canvas');
      canvas.className = 'stage-fx-canvas';
      canvas.style.zIndex = String(opts.zIndex ?? 2);
      this.stageEl.appendChild(canvas);

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize 2D canvas context');
      }

      let width = window.innerWidth;
      let height = window.innerHeight;
      const resizeCallbacks: Array<(w: number, h: number) => void> = [];

      const syncSize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        resizeCallbacks.forEach((cb) => cb(width, height));
      };

      syncSize();
      window.addEventListener('resize', syncSize);
      registerCleanup(() => {
        window.removeEventListener('resize', syncSize);
        canvas.remove();
      }, true);

      return {
        canvas,
        ctx,
        getSize: () => ({ width, height }),
        onResize: (cb) => {
          resizeCallbacks.push(cb);
        },
      };
    };

    const managedRaf = (fn: (time: number) => void) => {
      let active = true;
      let rafId = 0;
      const loop = (t: number) => {
        if (!active || !isCurrent()) return;
        fn(t);
        if (active && isCurrent()) {
          rafId = window.requestAnimationFrame(loop);
        }
      };
      rafId = window.requestAnimationFrame(loop);
      const cancel = () => {
        active = false;
        window.cancelAnimationFrame(rafId);
      };
      registerCleanup(cancel, true);
      return cancel;
    };

    const managedOn: TermBlockApi['on'] = (target, event, handler, options) => {
      target.addEventListener(event, handler, options);
      registerCleanup(() => target.removeEventListener(event, handler, options), true);
    };

    const termApi: TermBlockApi = {
      exec: (cmd) => this.host.execCommand(cmd),
      theme: (name) => this.host.setTheme(name),
      themes: this.host.getThemes(),
      print: (text) => this.host.printLine(text),
      html: (html) => this.host.printHtml(html),
      title: (text) => {
        this.host.setTitleOverride(text);
        registerCleanup(() => this.host.setTitleOverride(null), true);
      },
      css: (cssText) => {
        const styleEl = document.createElement('style');
        styleEl.dataset.mdLiveCss = String(runId);
        styleEl.textContent = cssText;
        document.head.appendChild(styleEl);
        registerCleanup(() => styleEl.remove(), true);
        return styleEl;
      },
      toast: (message, durationMs = 3400) => {
        const existing = this.stageEl.querySelector('.stage-toast');
        existing?.remove();

        const toast = document.createElement('div');
        toast.className = 'stage-toast';
        toast.textContent = message;
        this.stageEl.appendChild(toast);

        const removeToast = () => {
          toast.classList.add('is-leaving');
          window.setTimeout(() => toast.remove(), 220);
        };

        const timerId = window.setTimeout(removeToast, durationMs);
        registerCleanup(() => {
          window.clearTimeout(timerId);
          toast.remove();
        }, false);
      },
      banner: (headline, subtitle) => {
        const existing = this.stageEl.querySelector('.stage-banner');
        existing?.remove();

        const bannerEl = document.createElement('div');
        bannerEl.className = 'stage-banner';
        bannerEl.innerHTML = [
          `<div class="stage-banner-title">${escapeHtml(headline)}</div>`,
          subtitle ? `<div class="stage-banner-sub">${escapeHtml(subtitle)}</div>` : '',
        ].join('');
        this.stageEl.appendChild(bannerEl);
        registerCleanup(() => bannerEl.remove(), true);
      },
      profile: (data) => {
        const card = document.createElement('div');
        card.className = 'live-profile-card';

        const statusHtml = data.status
          ? `<span class="live-profile-status"><span class="live-status-dot"></span>${escapeHtml(data.status)}</span>`
          : '';
        const locationHtml = data.location
          ? `<span class="live-profile-loc">${escapeHtml(data.location)}</span>`
          : '';
        const tagsHtml = data.tags?.length
          ? `<div class="live-profile-tags">${data.tags.map((t) => `<span class="live-tag">${escapeHtml(t)}</span>`).join('')}</div>`
          : '';

        card.innerHTML = [
          '<div class="live-profile-head">',
          '  <div class="live-profile-id">',
          `    <div class="live-profile-name">${escapeHtml(data.name)}</div>`,
          data.role ? `    <div class="live-profile-role">${escapeHtml(data.role)}</div>` : '',
          '  </div>',
          `  <div class="live-profile-meta">${statusHtml}${locationHtml}</div>`,
          '</div>',
          data.bio ? `<p class="live-profile-bio">${escapeHtml(data.bio)}</p>` : '',
          tagsHtml,
        ].join('');

        if (data.links?.length) {
          const actions = document.createElement('div');
          actions.className = 'live-profile-links';
          for (const link of data.links) {
            if (link.url) {
              const a = document.createElement('a');
              a.className = 'live-link-btn';
              a.href = link.url;
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              a.textContent = `${link.label} ↗`;
              actions.appendChild(a);
            } else if (link.cmd) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'live-link-btn is-cmd';
              btn.textContent = `$ ${link.label}`;
              btn.addEventListener('click', () => {
                void this.host.execCommand(link.cmd!);
              });
              actions.appendChild(btn);
            }
          }
          card.appendChild(actions);
        }

        mountEl.appendChild(card);
        mountEl.hidden = false;
        run.hasPersistentResources = true;
        return card;
      },
      skills: (items) => {
        const wrap = document.createElement('div');
        wrap.className = 'live-skills';

        for (const [label, rawPct] of items) {
          const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
          const row = document.createElement('div');
          row.className = 'live-skill-row';
          row.innerHTML = [
            `<span class="live-skill-name">${escapeHtml(label)}</span>`,
            `<div class="live-skill-track"><div class="live-skill-fill" style="--pct:${pct}%"></div></div>`,
            `<span class="live-skill-pct">${pct}%</span>`,
          ].join('');
          wrap.appendChild(row);
        }

        mountEl.appendChild(wrap);
        mountEl.hidden = false;
        run.hasPersistentResources = true;
        return wrap;
      },
      stats: (items) => {
        const grid = document.createElement('div');
        grid.className = 'live-stats-grid';

        for (const item of items) {
          const cell = document.createElement('div');
          cell.className = 'live-stat-cell';
          cell.innerHTML = [
            `<div class="live-stat-value">${escapeHtml(String(item.value))}</div>`,
            `<div class="live-stat-label">${escapeHtml(item.label)}</div>`,
            item.hint ? `<div class="live-stat-hint">${escapeHtml(item.hint)}</div>` : '',
          ].join('');
          grid.appendChild(cell);
        }

        mountEl.appendChild(grid);
        mountEl.hidden = false;
        run.hasPersistentResources = true;
        return grid;
      },
      timeline: (items) => {
        const list = document.createElement('div');
        list.className = 'live-timeline';

        for (const item of items) {
          const row = document.createElement('div');
          row.className = 'live-timeline-item';
          row.innerHTML = [
            '<div class="live-timeline-dot" aria-hidden="true"></div>',
            '<div class="live-timeline-body">',
            `  <div class="live-timeline-head"><span class="live-timeline-title">${escapeHtml(item.title)}</span><span class="live-timeline-time">${escapeHtml(item.time)}</span></div>`,
            item.subtitle ? `  <div class="live-timeline-sub">${escapeHtml(item.subtitle)}</div>` : '',
            item.detail ? `  <div class="live-timeline-detail">${escapeHtml(item.detail)}</div>` : '',
            '</div>',
          ].join('');
          list.appendChild(row);
        }

        mountEl.appendChild(list);
        mountEl.hidden = false;
        run.hasPersistentResources = true;
        return list;
      },
      cards: (items) => {
        const grid = document.createElement('div');
        grid.className = 'live-cards-grid';

        for (const item of items) {
          const isInteractive = Boolean(item.url || item.cmd);
          const el = item.url ? document.createElement('a') : document.createElement('div');
          el.className = isInteractive ? 'live-card is-clickable' : 'live-card';

          if (item.url && el instanceof HTMLAnchorElement) {
            el.href = item.url;
            el.target = '_blank';
            el.rel = 'noopener noreferrer';
          } else if (item.cmd) {
            el.setAttribute('role', 'button');
            el.tabIndex = 0;
            const runCmd = () => void this.host.execCommand(item.cmd!);
            el.addEventListener('click', runCmd);
            el.addEventListener('keydown', (e: Event) => {
              const ke = e as KeyboardEvent;
              if (ke.key === 'Enter' || ke.key === ' ') {
                ke.preventDefault();
                runCmd();
              }
            });
          }

          const arrow = item.url ? '↗' : item.cmd ? '↵' : '';
          el.innerHTML = [
            '<div class="live-card-head">',
            `  <span class="live-card-title">${escapeHtml(item.title)}</span>`,
            item.tag ? `  <span class="live-card-tag">${escapeHtml(item.tag)}</span>` : '',
            arrow ? `  <span class="live-card-arrow">${arrow}</span>` : '',
            '</div>',
            item.desc ? `<div class="live-card-desc">${escapeHtml(item.desc)}</div>` : '',
          ].join('');

          grid.appendChild(el);
        }

        mountEl.appendChild(grid);
        mountEl.hidden = false;
        run.hasPersistentResources = true;
        return grid;
      },
      clock: (opts = {}) => {
        const box = document.createElement('div');
        box.className = 'live-clock';
        const label = opts.label ?? 'LOCAL TIME';
        const showSeconds = opts.showSeconds ?? true;

        const labelEl = document.createElement('span');
        labelEl.className = 'live-clock-label';
        labelEl.textContent = label;

        const timeEl = document.createElement('span');
        timeEl.className = 'live-clock-time';

        const dateEl = document.createElement('span');
        dateEl.className = 'live-clock-date';

        box.append(labelEl, timeEl, dateEl);

        const renderTime = () => {
          const now = new Date();
          try {
            timeEl.textContent = now.toLocaleTimeString('en-GB', {
              timeZone: opts.timeZone,
              hour: '2-digit',
              minute: '2-digit',
              second: showSeconds ? '2-digit' : undefined,
              hour12: false,
            });
            dateEl.textContent = now.toLocaleDateString('en-CA', {
              timeZone: opts.timeZone,
            });
          } catch {
            timeEl.textContent = now.toTimeString().slice(0, showSeconds ? 8 : 5);
            dateEl.textContent = now.toISOString().slice(0, 10);
          }
        };

        renderTime();
        const timerId = window.setInterval(() => {
          if (isCurrent()) renderTime();
        }, 1000);
        registerCleanup(() => window.clearInterval(timerId), true);

        mountEl.appendChild(box);
        mountEl.hidden = false;
        run.hasPersistentResources = true;
        return box;
      },
      ascii: (input) => {
        const cfg: AsciiMetaConfig = typeof input === 'string' ? { text: input } : input;
        const wrap = document.createElement('div');
        wrap.className = 'live-ascii-wrap';
        mountEl.appendChild(wrap);
        mountEl.hidden = false;
        const mounted = mountAsciiArt(wrap, cfg, { defaultEffect: 'glint' });
        registerCleanup(() => {
          mounted.stop();
          wrap.remove();
        }, true);
        return wrap;
      },
      asciiPieces: BUILTIN_ASCII_PIECES,
      window: {
        shake: () => this.host.triggerWindowFx('shake'),
        glitch: () => this.host.triggerWindowFx('glitch'),
        pulse: () => this.host.triggerWindowFx('pulse'),
        maximize: () => this.host.maximizeWindow(),
        restore: () => this.host.restoreWindow(),
        reset: () => this.host.resetWindow(),
      },
      stage: {
        canvas: createCanvas,
        overlay: (opts = {}) => {
          const div = document.createElement('div');
          div.className = 'stage-fx-overlay';
          div.style.zIndex = String(opts.zIndex ?? 3);
          this.stageEl.appendChild(div);
          registerCleanup(() => div.remove(), true);
          return div;
        },
      },
      fx: {
        stars: (opts = {}) => {
          const count = Math.max(12, Math.min(140, opts.count ?? 52));
          const interactive = opts.interactive ?? true;
          const stage = createCanvas({ zIndex: 2 });
          const { ctx } = stage;
          const mouse = { x: -9999, y: -9999 };
          const nodes: Array<{ x: number; y: number; vx: number; vy: number; r: number }> = [];

          const spawn = (w: number, h: number) => {
            nodes.length = 0;
            for (let i = 0; i < count; i++) {
              nodes.push({
                x: Math.random() * w,
                y: Math.random() * h,
                vx: (Math.random() - 0.5) * 0.55,
                vy: (Math.random() - 0.5) * 0.55,
                r: Math.random() * 1.5 + 0.8,
              });
            }
          };

          const size = stage.getSize();
          spawn(size.width, size.height);
          stage.onResize(spawn);

          if (interactive) {
            managedOn(window, 'mousemove', (ev) => {
              const e = ev as MouseEvent;
              mouse.x = e.clientX;
              mouse.y = e.clientY;
            });
          }

          managedRaf(() => {
            const { width, height } = stage.getSize();
            const accent =
              getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7aa2f7';
            ctx.clearRect(0, 0, width, height);

            for (let i = 0; i < nodes.length; i++) {
              const a = nodes[i];
              a.x += a.vx;
              a.y += a.vy;
              if (a.x < 0 || a.x > width) a.vx *= -1;
              if (a.y < 0 || a.y > height) a.vy *= -1;

              if (interactive) {
                const mdx = mouse.x - a.x;
                const mdy = mouse.y - a.y;
                const md = Math.hypot(mdx, mdy);
                if (md < 160 && md > 8) {
                  a.x += (mdx / md) * 0.45;
                  a.y += (mdy / md) * 0.45;
                  ctx.strokeStyle = accent;
                  ctx.globalAlpha = (1 - md / 160) * 0.42;
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  ctx.moveTo(a.x, a.y);
                  ctx.lineTo(mouse.x, mouse.y);
                  ctx.stroke();
                }
              }

              for (let j = i + 1; j < nodes.length; j++) {
                const b = nodes[j];
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                if (d < 115) {
                  ctx.strokeStyle = accent;
                  ctx.globalAlpha = (1 - d / 115) * 0.2;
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
        },
        matrix: (opts = {}) => {
          const speed = opts.speed ?? 55;
          const opacity = opts.opacity ?? 0.32;
          const stage = createCanvas({ zIndex: 2 });
          const { ctx } = stage;
          const chars = '01アイウエオカキクケコサシスセソ<>/{}[]$#';
          const fontSize = 14;
          let drops: number[] = [];

          const resetCols = (w: number) => {
            const cols = Math.ceil(w / fontSize);
            drops = Array.from({ length: cols }, () => Math.floor(Math.random() * -30));
          };

          resetCols(stage.getSize().width);
          stage.onResize((w) => resetCols(w));

          const id = window.setInterval(() => {
            if (!isCurrent()) return;
            const { width, height } = stage.getSize();
            const color =
              getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#33ff66';
            ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
            ctx.fillRect(0, 0, width, height);
            ctx.fillStyle = color;
            ctx.globalAlpha = opacity;
            ctx.font = `${fontSize}px monospace`;

            for (let i = 0; i < drops.length; i++) {
              const text = chars[Math.floor(Math.random() * chars.length)];
              ctx.fillText(text, i * fontSize, drops[i] * fontSize);
              if (drops[i] * fontSize > height && Math.random() > 0.975) {
                drops[i] = 0;
              }
              drops[i]++;
            }
            ctx.globalAlpha = 1;
          }, speed);

          registerCleanup(() => window.clearInterval(id), true);
        },
        confetti: (opts = {}) => {
          const count = Math.min(140, opts.count ?? 64);
          const stage = createCanvas({ zIndex: 40 });
          const { ctx } = stage;
          const { width, height } = stage.getSize();
          const palette = ['#7aa2f7', '#9ece6a', '#bb9af7', '#7dcfff', '#e0af68', '#f7768e'];
          const particles = Array.from({ length: count }, () => {
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
            const velocity = 5 + Math.random() * 8;
            return {
              x: width / 2 + (Math.random() - 0.5) * 120,
              y: height * 0.45,
              vx: Math.cos(angle) * velocity,
              vy: Math.sin(angle) * velocity,
              size: 4 + Math.random() * 4,
              rot: Math.random() * Math.PI * 2,
              vr: (Math.random() - 0.5) * 0.25,
              color: palette[Math.floor(Math.random() * palette.length)],
              life: 1,
            };
          });

          const cancel = managedRaf(() => {
            const sz = stage.getSize();
            ctx.clearRect(0, 0, sz.width, sz.height);
            let alive = 0;
            for (const p of particles) {
              if (p.life <= 0) continue;
              alive++;
              p.x += p.vx;
              p.y += p.vy;
              p.vy += 0.22;
              p.vx *= 0.99;
              p.rot += p.vr;
              p.life -= 0.014;
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.globalAlpha = Math.max(0, p.life);
              ctx.fillStyle = p.color;
              ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
              ctx.restore();
            }
            if (alive === 0) {
              cancel();
              stage.canvas.remove();
            }
          });
        },
      },
      interval: (fn, ms) => {
        const id = window.setInterval(() => {
          if (isCurrent()) fn();
        }, ms);
        registerCleanup(() => window.clearInterval(id), true);
        return id;
      },
      timeout: (fn, ms) => {
        const id = window.setTimeout(() => {
          if (isCurrent()) fn();
        }, ms);
        registerCleanup(() => window.clearTimeout(id), false);
        return id;
      },
      raf: managedRaf,
      on: managedOn,
    };

    const onCleanup = (fn: () => void) => registerCleanup(fn, true);

    try {
      const runner = new AsyncFunction('term', 'mount', 'console', 'onCleanup', jsCode);
      const returnVal = await runner(termApi, mountEl, sandboxConsole, onCleanup);

      if (!isCurrent()) return;

      if (mountEl.childNodes.length > 0) {
        mountEl.hidden = false;
        run.hasPersistentResources = true;
      }

      if (returnVal !== undefined) {
        this.appendOutputLine(outputEl, `← ${formatLogArg(returnVal)}`, 'return');
      }

      if (!run.hasPersistentResources) {
        this.activeRuns.delete(blockEl);
        blockEl.classList.remove('is-running');
        if (stopBtn) stopBtn.hidden = true;
      }
    } catch (err) {
      if (!isCurrent()) return;
      this.appendOutputLine(outputEl, formatLogArg(err), 'error');
      this.activeRuns.delete(blockEl);
      blockEl.classList.remove('is-running');
      if (stopBtn) stopBtn.hidden = true;
    }
  }

  private appendOutputLine(
    outputEl: HTMLElement,
    text: string,
    level: 'log' | 'info' | 'warn' | 'error' | 'return',
  ): void {
    outputEl.hidden = false;
    const line = document.createElement('div');
    line.className = `md-run-line is-${level}`;
    line.textContent = text;
    outputEl.appendChild(line);
  }
}
