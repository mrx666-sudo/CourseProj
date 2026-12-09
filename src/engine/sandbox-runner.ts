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

export interface TermBlockApi {
  exec: (cmd: string) => Promise<void>;
  theme: (name: string) => boolean;
  themes: string[];
  print: (text: string) => void;
  html: (html: string) => void;
  title: (text: string) => void;
  css: (cssText: string) => HTMLStyleElement;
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
  return (
    code
      // Remove top-level interface / type alias blocks
      .replace(/^\s*(?:export\s+)?interface\s+\w+(?:<[^>]*>)?\s*\{[\s\S]*?^\s*\}\s*$/gm, '')
      .replace(/^\s*(?:export\s+)?type\s+\w+(?:<[^>]*>)?\s*=\s*[^;]+;\s*$/gm, '')
      // Remove `as Type` assertions
      .replace(/\s+as\s+[A-Za-z_][\w.<>[\]|&\s]*(?=[;,\)\]\}\n])/g, '')
      // Remove simple variable type annotations: `const x: Foo =`
      .replace(
        /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*[A-Za-z_][\w.<>[\]|&\s]*(?=\s*[=;,\)])/g,
        '$1 $2',
      )
      // Remove simple function parameter type annotations: `(a: string, b: number)`
      .replace(
        /([(,]\s*[A-Za-z_$][\w$]*\??)\s*:\s*[A-Za-z_][\w.<>[\]|&\s]*(?=\s*[,)=])/g,
        '$1',
      )
      // Remove simple return type annotations before `{` or `=>`
      .replace(/\)\s*:\s*[A-Za-z_][\w.<>[\]|&\s]*(?=\s*(?:\{|=>))/g, ')')
  );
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

  /** Auto-run any `live` blocks inside a newly rendered Markdown article */
  hydrateArticle(articleEl: HTMLElement): void {
    const liveBlocks = articleEl.querySelectorAll<HTMLElement>('.md-code-block[data-live="true"]');
    liveBlocks.forEach((block) => {
      void this.runBlock(block);
    });
  }

  /** Stop all active blocks inside a specific Markdown article */
  cleanupArticle(articleEl: HTMLElement): void {
    const blocks = articleEl.querySelectorAll<HTMLElement>('.md-code-block.is-runnable');
    blocks.forEach((block) => this.stopBlock(block));
  }

  /** Stop all active blocks across the whole terminal */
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

  /** Capture indices of blocks currently running inside an article (for seamless HMR re-run) */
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

  /** Hydrate an HMR-replaced article: run all `live` blocks + any blocks that were running before HMR */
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
      // Save edited text back onto block & close editor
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
    const lineCount = Math.max(4, Math.min(26, currentSource.split('\n').length + 1));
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
    // Clean up any previous run on this block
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

    // Resolve JS source to run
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

    // Intercept console calls for this block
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

    // Build Intervention SDK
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
      window: {
        shake: () => this.host.triggerWindowFx('shake'),
        glitch: () => this.host.triggerWindowFx('glitch'),
        pulse: () => this.host.triggerWindowFx('pulse'),
        maximize: () => this.host.maximizeWindow(),
        restore: () => this.host.restoreWindow(),
        reset: () => this.host.resetWindow(),
      },
      stage: {
        canvas: (opts = {}) => {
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
        },
        overlay: (opts = {}) => {
          const div = document.createElement('div');
          div.className = 'stage-fx-overlay';
          div.style.zIndex = String(opts.zIndex ?? 3);
          this.stageEl.appendChild(div);
          registerCleanup(() => div.remove(), true);
          return div;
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
      raf: (fn) => {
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
      },
      on: (target, event, handler, options) => {
        target.addEventListener(event, handler, options);
        registerCleanup(() => target.removeEventListener(event, handler, options), true);
      },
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

      // If no persistent resources (timers/canvas/css/mount) were registered, mark as finished cleanly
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

  private appendOutputLine(outputEl: HTMLElement, text: string, level: 'log' | 'info' | 'warn' | 'error' | 'return'): void {
    outputEl.hidden = false;
    const line = document.createElement('div');
    line.className = `md-run-line is-${level}`;
    line.textContent = text;
    outputEl.appendChild(line);
  }
}
