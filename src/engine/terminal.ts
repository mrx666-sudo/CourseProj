import { mountAsciiArt } from './ascii-art';
import { AutoPilot } from './autopilot';
import { createBuiltinCommands } from './commands';
import { HtmlRouter } from './html-router';
import { parseCommandLine } from './parser';
import { Readline, type CompletionResult } from './readline';
import { decodeBase64Utf8, SandboxRunner } from './sandbox-runner';
import type { CommandContext, CommandDefinition, TerminalConfig, VfsDir, VfsFileMeta } from './types';
import { VirtualFileSystem } from './vfs';

const STORAGE_HISTORY_KEY = 'htmlterminal:history';
const STORAGE_THEME_KEY = 'htmlterminal:theme';
const MAX_HISTORY = 200;

export const AVAILABLE_THEMES = ['tokyo-night', 'catppuccin', 'gruvbox', 'dracula', 'phosphor'] as const;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted file:// or private browsing contexts
  }
}

export interface TerminalStatusInfo {
  user: string;
  host: string;
  cwd: string;
  itemCount: number;
  theme: string;
  exitCode: number;
  autoRunning: boolean;
}

export interface TerminalWindowBridge {
  setTitleOverride: (title: string | null) => void;
  triggerFx: (fx: 'shake' | 'glitch' | 'pulse') => void;
  maximize: () => void;
  restore: () => void;
  reset: () => void;
}

export interface TerminalEngineOptions {
  container: HTMLElement;
  vfsRoot: VfsDir;
  buildTime: string;
  config?: Partial<TerminalConfig>;
  onStatusChange?: (info: TerminalStatusInfo) => void;
  isWindowHidden?: () => boolean;
  windowBridge?: TerminalWindowBridge;
}

export class TerminalEngine {
  private readonly container: HTMLElement;
  private readonly outputEl: HTMLDivElement;
  private readonly vfs: VirtualFileSystem;
  private readonly router: HtmlRouter;
  private readonly readline: Readline;
  private readonly autoPilot: AutoPilot;
  private readonly sandbox: SandboxRunner;
  private readonly config: TerminalConfig;
  private buildTime: string;
  private readonly onStatusChange?: (info: TerminalStatusInfo) => void;
  private readonly isWindowHidden?: () => boolean;
  private readonly windowBridge?: TerminalWindowBridge;

  private readonly commands = new Map<string, CommandDefinition>();
  private readonly primaryCommands: CommandDefinition[] = [];
  private history: string[] = [];
  private lastExitCode = 0;
  private currentTheme: string;
  private isExecuting = false;
  private isBootTyping = false;
  private skipBootTyping: (() => void) | null = null;
  private asciiIntroCleanups: Array<() => void> = [];
  private skipAsciiIntro: (() => void) | null = null;

  constructor(options: TerminalEngineOptions) {
    this.container = options.container;
    this.buildTime = options.buildTime;
    this.onStatusChange = options.onStatusChange;
    this.isWindowHidden = options.isWindowHidden;
    this.windowBridge = options.windowBridge;
    this.config = {
      user: options.config?.user ?? 'visitor',
      host: options.config?.host ?? 'terminal',
      defaultTheme: options.config?.defaultTheme ?? 'tokyo-night',
      startupFile: options.config?.startupFile,
    };

    this.vfs = new VirtualFileSystem(options.vfsRoot);
    this.currentTheme = this.loadTheme();
    this.applyTheme(this.currentTheme);
    this.history = this.loadHistory();

    // Register builtins
    for (const cmd of createBuiltinCommands()) {
      this.registerCommand(cmd);
    }

    // Output container
    this.outputEl = document.createElement('div');
    this.outputEl.className = 'term-output';
    this.container.appendChild(this.outputEl);

    // HTML viewer router
    this.router = new HtmlRouter(this.vfs, {
      onClose: () => {
        this.updateTitle();
        this.readline.focus();
      },
      onUserInteract: () => {
        this.autoPilot.notifyActivity();
      },
    });

    // Readline prompt & input controller
    this.readline = new Readline({
      getPromptHtml: () => this.renderPromptHtml(),
      getHistory: () => this.history,
      onSubmit: (line) => void this.executeInput(line),
      onInterrupt: (currentLine) => {
        this.appendPromptEcho(`${currentLine}^C`);
        this.lastExitCode = 130;
        this.emitStatus();
        this.scrollToBottom();
      },
      onClear: () => {
        this.clearScreen();
      },
      onEof: () => {
        this.appendPromptEcho('exit');
        this.appendTextLine('logout (Tip: close tab or type "help" to keep exploring)', 'term-muted');
        this.scrollToBottom();
      },
      onComplete: (buffer, cursor) => this.computeCompletions(buffer, cursor),
      onShowCompletions: (matches) => this.showCompletionCandidates(matches),
      onScrollToBottom: () => this.scrollToBottom(),
    });

    this.container.appendChild(this.readline.element);

    this.sandbox = new SandboxRunner({
      execCommand: (cmd) => this.executeInput(cmd, { fromAuto: true }),
      setTheme: (theme) => this.setTheme(theme),
      getThemes: () => [...AVAILABLE_THEMES],
      printLine: (text, cls) => {
        this.appendTextLine(text, cls);
        this.scrollToBottom();
      },
      printHtml: (html, cls) => {
        this.appendHtmlBlock(html, cls);
        this.scrollToBottom();
      },
      setTitleOverride: (title) => this.windowBridge?.setTitleOverride(title),
      triggerWindowFx: (fx) => this.windowBridge?.triggerFx(fx),
      maximizeWindow: () => this.windowBridge?.maximize(),
      restoreWindow: () => this.windowBridge?.restore(),
      resetWindow: () => this.windowBridge?.reset(),
    });

    this.autoPilot = new AutoPilot({
      vfs: this.vfs,
      isPromptEmpty: () => this.readline.isEmpty(),
      isAtBottom: () => {
        const { scrollTop, clientHeight, scrollHeight } = this.container;
        return scrollHeight - scrollTop - clientHeight <= 12;
      },
      isBusy: () => this.isExecuting || this.isBootTyping,
      isWindowHidden: () => this.isWindowHidden?.() ?? false,
      isHtmlViewerActive: () => this.router.active,
      setPromptBuffer: (text) => this.readline.setProgrammaticBuffer(text),
      getPromptBuffer: () => this.readline.getBuffer(),
      executeCommand: (cmd) => this.executeInput(cmd, { fromAuto: true }),
      closeHtmlViewer: () => this.router.close(),
      onRunningChange: () => this.emitStatus(),
    });

    this.bindContainerEvents();
    this.updateTitle();
    this.emitStatus();
    this.router.initFromHash();

    const startupPath = this.config.startupFile;
    const startupNode = startupPath ? this.vfs.getNode(startupPath) : null;

    if (!this.router.active && startupNode && startupNode.type === 'file') {
      const quoted = /\s/.test(startupNode.path) ? `"${startupNode.path}"` : startupNode.path;
      void this.executeInput(`cat ${quoted}`, { fromAuto: true });
    } else {
      this.printMotd();
      if (!this.router.active) {
        this.readline.focus();
      }
    }
  }

  focus(): void {
    if (!this.router.active) {
      this.readline.focus();
    }
  }

  blur(): void {
    this.readline.blur();
  }

  isHtmlViewerActive(): boolean {
    return this.router.active;
  }

  cycleTheme(): string {
    const idx = AVAILABLE_THEMES.indexOf(this.currentTheme as (typeof AVAILABLE_THEMES)[number]);
    const next = AVAILABLE_THEMES[(idx + 1) % AVAILABLE_THEMES.length];
    this.setTheme(next);
    return next;
  }

  getStatus(): TerminalStatusInfo {
    const entries = this.vfs.listDir(this.vfs.cwd, false) ?? [];
    return {
      user: this.config.user,
      host: this.config.host,
      cwd: this.vfs.cwd,
      itemCount: entries.length,
      theme: this.currentTheme,
      exitCode: this.lastExitCode,
      autoRunning: this.autoPilot.getStatus().running,
    };
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  registerCommand(cmd: CommandDefinition): void {
    this.primaryCommands.push(cmd);
    this.commands.set(cmd.name, cmd);
    if (cmd.aliases) {
      for (const alias of cmd.aliases) {
        this.commands.set(alias, cmd);
      }
    }
  }

  async runProgrammaticCommand(line: string): Promise<void> {
    if (this.isExecuting) return;
    await this.executeInput(line);
  }

  /** Zero-reload HMR handler when files inside `mds/` are edited during `pnpm dev` */
  applyHmrVfsUpdate(tree: VfsDir, changedPath: string, nextBuildTime: string): void {
    this.vfs.replaceRoot(tree);
    this.buildTime = nextBuildTime;

    const updatedNode = this.vfs.getNode(changedPath);
    if (updatedNode && updatedNode.type === 'file' && updatedNode.kind === 'markdown' && updatedNode.html) {
      const existingHeroes = this.outputEl.querySelectorAll<HTMLElement>('.md-ascii-hero');
      existingHeroes.forEach((hero) => {
        if (hero.getAttribute('data-source') !== changedPath) return;
        this.clearAsciiIntros();
        hero.innerHTML = '';
        if (updatedNode.meta?.ascii) {
          const mounted = mountAsciiArt(hero, updatedNode.meta.ascii, { defaultEffect: 'type' });
          this.asciiIntroCleanups.push(mounted.stop);
        } else {
          hero.remove();
        }
      });

      const articles = this.outputEl.querySelectorAll<HTMLElement>('article.md-rendered');
      articles.forEach((article) => {
        if (article.getAttribute('data-source') !== changedPath) return;
        const runningIndices = this.sandbox.getRunningBlockIndices(article);
        this.sandbox.cleanupArticle(article);
        article.innerHTML = updatedNode.html ?? '';
        article.classList.remove('is-hmr-flash');
        void article.offsetWidth;
        article.classList.add('is-hmr-flash');
        this.sandbox.hydrateAfterHmr(article, runningIndices);
      });
    }

    this.readline.refreshPrompt();
    this.updateTitle();
    this.emitStatus();
  }

  private bindContainerEvents(): void {
    // Reset idle countdown when user scrolls inside the terminal (e.g., dragging scrollbar)
    this.container.addEventListener(
      'scroll',
      () => {
        this.autoPilot.notifyScroll();
      },
      { passive: true },
    );

    // Click anywhere on terminal to focus input (unless selecting text or clicking interactive elements)
    this.container.addEventListener('mouseup', (e) => {
      if (this.router.active) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, textarea, input, select, .md-code-bar, .md-run-mount')) return;
      const selection = window.getSelection()?.toString();
      if (selection && selection.length > 0) return;
      this.readline.focus();
    });

    // Delegate clicks on runnable code block actions, copy buttons & internal Markdown VFS links
    this.outputEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const actionBtn = target.closest<HTMLButtonElement>('button[data-action]');
      if (actionBtn) {
        const blockEl = actionBtn.closest<HTMLElement>('.md-code-block');
        if (!blockEl) return;
        const action = actionBtn.getAttribute('data-action');

        if (action === 'copy') {
          const editor = blockEl.querySelector<HTMLTextAreaElement>('.md-code-editor');
          const text =
            editor?.value ??
            blockEl.dataset.editedSource ??
            decodeBase64Utf8(blockEl.getAttribute('data-raw-b64') ?? '');
          void navigator.clipboard?.writeText(text).then(() => {
            const prev = actionBtn.textContent;
            actionBtn.textContent = 'copied';
            actionBtn.classList.add('is-copied');
            window.setTimeout(() => {
              actionBtn.textContent = prev || 'copy';
              actionBtn.classList.remove('is-copied');
            }, 1200);
          });
          return;
        }

        if (action === 'edit') {
          this.sandbox.toggleEdit(blockEl);
          return;
        }
      }

      const codeBar = target.closest<HTMLElement>('.md-code-bar');
      if (codeBar) {
        const blockEl = codeBar.closest<HTMLElement>('.md-code-block');
        if (blockEl) {
          const isCollapsed = blockEl.classList.toggle('is-collapsed');
          codeBar.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        }
        return;
      }

      const vfsLink = target.closest<HTMLAnchorElement>('a[data-vfs-href]');
      if (vfsLink) {
        e.preventDefault();
        const href = vfsLink.getAttribute('data-vfs-href');
        if (href) {
          const quoted = /\s/.test(href) ? `"${href}"` : href;
          void this.runProgrammaticCommand(`cat ${quoted}`);
        }
      }
    });

    // Global keydown: skip boot MOTD / ASCII intro or refocus terminal on typing
    window.addEventListener('keydown', (e) => {
      if (this.skipBootTyping) {
        this.skipBootTyping();
      }
      if (this.skipAsciiIntro) {
        this.skipAsciiIntro();
      }
      if (this.router.active || this.isWindowHidden?.()) return;
      if (e.metaKey || e.altKey) return;
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey && e.key.toLowerCase() === 'c') {
        const selection = window.getSelection()?.toString();
        if (selection) return;
      }
      if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Tab') {
        this.readline.focus();
      }
    });
  }

  private printMotd(): void {
    const buildDate = this.buildTime.replace('T', ' ').slice(0, 19) + ' UTC';
    const line1Plain = `HTMLTerminal 1.0.0-singlefile (tty1) built ${buildDate}`;
    const line2Plain = `Type ls to browse, cat README.md to read, auto for demo, or help for commands.`;

    const finalHtml = [
      `<div class="motd-line">HTMLTerminal 1.0.0-singlefile (tty1) <span class="term-muted">built ${escapeHtml(buildDate)}</span></div>`,
      `<div class="motd-line term-muted">Type <span class="term-accent">ls</span> to browse, <span class="term-accent">cat README.md</span> to read, <span class="term-accent">auto</span> for demo, or <span class="term-accent">help</span> for commands.</div>`,
    ].join('');

    const motdEl = document.createElement('div');
    motdEl.className = 'term-block motd';

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      motdEl.innerHTML = finalHtml;
      this.outputEl.appendChild(motdEl);
      return;
    }

    const line1El = document.createElement('div');
    line1El.className = 'motd-line';
    const line2El = document.createElement('div');
    line2El.className = 'motd-line term-muted';
    motdEl.append(line1El, line2El);
    this.outputEl.appendChild(motdEl);

    this.isBootTyping = true;
    let cancelled = false;
    let timerId: number | null = null;

    const finishImmediately = () => {
      if (cancelled) return;
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      motdEl.innerHTML = finalHtml;
      this.isBootTyping = false;
      this.skipBootTyping = null;
      this.scrollToBottom();
    };

    this.skipBootTyping = finishImmediately;

    let idx1 = 0;
    let idx2 = 0;
    const step = () => {
      if (cancelled) return;
      if (idx1 < line1Plain.length) {
        idx1 = Math.min(line1Plain.length, idx1 + 2);
        line1El.textContent = line1Plain.slice(0, idx1);
        timerId = window.setTimeout(step, 18);
        return;
      }
      if (idx2 < line2Plain.length) {
        idx2 = Math.min(line2Plain.length, idx2 + 2);
        line2El.textContent = line2Plain.slice(0, idx2);
        timerId = window.setTimeout(step, 16);
        return;
      }
      finishImmediately();
    };

    timerId = window.setTimeout(step, 140);
  }

  private renderPromptHtml(): string {
    const statusCls = this.lastExitCode === 0 ? 'prompt-symbol' : 'prompt-symbol is-error';
    return [
      `<span class="prompt-user">${escapeHtml(this.config.user)}@${escapeHtml(this.config.host)}</span>`,
      `<span class="prompt-colon">:</span>`,
      `<span class="prompt-cwd">${escapeHtml(this.vfs.cwd)}</span>`,
      `<span class="${statusCls}">$ </span>`,
    ].join('');
  }

  private getEnv(): Record<string, string> {
    return {
      USER: this.config.user,
      HOSTNAME: this.config.host,
      HOME: '~',
      PWD: this.vfs.cwd,
      OLDPWD: this.vfs.prevCwd,
      SHELL: '/bin/htmlsh',
      TERM: 'xterm-256color',
      THEME: this.currentTheme,
      '?': String(this.lastExitCode),
    };
  }

  private async executeInput(rawInput: string, options: { fromAuto?: boolean } = {}): Promise<void> {
    if (this.skipBootTyping) {
      this.skipBootTyping();
    }
    const trimmed = rawInput.trim();
    this.appendPromptEcho(rawInput);

    if (!trimmed) {
      this.scrollToBottom();
      return;
    }

    if (!options.fromAuto) {
      this.pushHistory(trimmed);
      this.autoPilot.notifyActivity();
    }

    const parsed = parseCommandLine(trimmed, this.getEnv());
    if (parsed.error) {
      this.appendTextLine(`htmlsh: ${parsed.error}`, 'term-error');
      this.lastExitCode = 2;
      this.readline.refreshPrompt();
      this.scrollToBottom();
      return;
    }

    this.isExecuting = true;
    this.readline.setVisible(false);
    let renderedMarkdown = false;

    try {
      let exitCode = 0;

      for (let i = 0; i < parsed.pipelines.length; i++) {
        const pipeline = parsed.pipelines[i];

        if (i > 0) {
          const prevOp = parsed.pipelines[i - 1].operatorAfter;
          if (prevOp === '&&' && exitCode !== 0) continue;
          if (prevOp === '||' && exitCode === 0) continue;
        }

        let pipeData: string | null = null;

        for (let c = 0; c < pipeline.commands.length; c++) {
          const simple = pipeline.commands[c];
          const isPipedOut = c < pipeline.commands.length - 1;
          const cmdName = simple.argv[0];
          const args = simple.argv.slice(1);
          const cmd = this.commands.get(cmdName);

          if (!cmd) {
            this.appendTextLine(`htmlsh: ${cmdName}: command not found`, 'term-error');
            exitCode = 127;
            pipeData = null;
            break;
          }

          let capturedOut = '';
          const ctx: CommandContext = {
            args,
            rawCommand: simple.raw,
            stdin: pipeData,
            isPipedOut,
            vfs: this.vfs,
            config: this.config,
            env: this.getEnv(),
            history: [...this.history],
            lastExitCode: this.lastExitCode,
            buildTime: this.buildTime,
            write: (text, className) => {
              if (isPipedOut) {
                capturedOut += text;
              } else {
                this.appendInlineText(text, className);
              }
            },
            writeln: (text = '', className) => {
              if (isPipedOut) {
                capturedOut += `${text}\n`;
              } else {
                this.appendTextLine(text, className);
              }
            },
            writeHtml: (html, className) => {
              if (isPipedOut) {
                const tmp = document.createElement('div');
                tmp.innerHTML = html;
                capturedOut += `${tmp.textContent ?? ''}\n`;
              } else {
                this.appendHtmlBlock(html, className);
              }
            },
            writeMarkdown: async (html, sourcePath, meta) => {
              if (isPipedOut) {
                const tmp = document.createElement('div');
                tmp.innerHTML = html;
                capturedOut += `${tmp.textContent ?? ''}\n`;
              } else {
                renderedMarkdown = true;
                await this.appendMarkdownBlock(html, sourcePath, meta);
              }
            },
            writeError: (text) => {
              this.appendTextLine(text, 'term-error');
            },
            clear: () => this.clearScreen(),
            clearHistory: () => this.clearHistory(),
            openHtml: (file) => this.router.open(file),
            closeHtml: () => this.router.close(),
            getAutoPilotStatus: () => this.autoPilot.getStatus(),
            startAutoPilot: () => this.autoPilot.startManual(),
            stopAutoPilot: () => this.autoPilot.stop(true),
            setAutoPilotIdleEnabled: (enabled) => this.autoPilot.setIdleEnabled(enabled),
            resetLiveEffects: () => {
              const stopped = this.sandbox.stopAll();
              this.windowBridge?.reset();
              this.windowBridge?.setTitleOverride(null);
              return stopped;
            },
            getTheme: () => this.currentTheme,
            setTheme: (theme) => this.setTheme(theme),
            listThemes: () => [...AVAILABLE_THEMES],
            getCommands: () => [...this.primaryCommands],
            getCommand: (name) => this.commands.get(name),
          };

          exitCode = await cmd.execute(ctx);
          pipeData = isPipedOut ? capturedOut : null;
        }
      }

      this.lastExitCode = exitCode;
    } finally {
      this.isExecuting = false;
      this.readline.setVisible(true);
      this.readline.refreshPrompt();
      this.updateTitle();
      this.emitStatus();
      if (renderedMarkdown) {
        this.scrollToTop();
        if (!this.router.active && !this.isWindowHidden?.()) {
          this.readline.focus(false);
        }
      } else {
        this.scrollToBottom();
        if (!this.router.active && !this.isWindowHidden?.()) {
          this.readline.focus(true);
        }
      }
    }
  }

  private computeCompletions(buffer: string, cursor: number): CompletionResult {
    const beforeCursor = buffer.slice(0, cursor);
    // Find current command segment after last operator (|, &&, ||, ;)
    const segMatch = beforeCursor.match(/(?:^|[;|&])\s*([^;|&]*)$/);
    const segment = segMatch ? segMatch[1] : beforeCursor;
    const segOffset = beforeCursor.length - segment.length;

    // Locate token under cursor
    const lastSpace = segment.search(/\S+$/);
    const tokenStart = lastSpace === -1 ? cursor : segOffset + lastSpace;
    const currentToken = buffer.slice(tokenStart, cursor);

    const wordsBefore = segment
      .slice(0, Math.max(0, tokenStart - segOffset))
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    // Completing command name
    if (wordsBefore.length === 0) {
      const allNames = Array.from(this.commands.keys()).sort();
      const matches = allNames.filter((n) => n.startsWith(currentToken));
      return { matches, tokenStart, tokenEnd: cursor, appendSpace: true };
    }

    // Completing command argument
    const cmdName = wordsBefore[0];
    const cmd = this.commands.get(cmdName);
    let matches: string[];

    if (cmd?.complete) {
      matches = cmd.complete({
        args: wordsBefore.slice(1),
        current: currentToken,
        vfs: this.vfs,
        themes: [...AVAILABLE_THEMES],
        commands: this.primaryCommands.map((c) => c.name).sort(),
      });
    } else {
      matches = this.vfs.completePath(currentToken, false);
    }

    return {
      matches,
      tokenStart,
      tokenEnd: cursor,
      appendSpace: true,
    };
  }

  private showCompletionCandidates(matches: string[]): void {
    this.appendPromptEcho(this.readline.getBuffer());
    const html = matches
      .map((m) => {
        const cls = m.endsWith('/') ? 'vfs-dir' : m.endsWith('.html') ? 'vfs-html' : m.endsWith('.md') ? 'vfs-md' : '';
        return `<span class="ls-grid-item ${cls}">${escapeHtml(m)}</span>`;
      })
      .join('');
    this.appendHtmlBlock(html, 'ls-grid');
    this.scrollToBottom();
  }

  private appendPromptEcho(commandText: string): void {
    const row = document.createElement('div');
    row.className = 'term-history-cmd';
    row.innerHTML = `<span class="term-prompt">${this.renderPromptHtml()}</span><span class="term-cmd-text">${escapeHtml(commandText)}</span>`;
    this.outputEl.appendChild(row);
  }

  private appendTextLine(text: string, className?: string): void {
    const div = document.createElement('div');
    div.className = className ? `term-line ${className}` : 'term-line';
    div.textContent = text;
    this.outputEl.appendChild(div);
  }

  private appendInlineText(text: string, className?: string): void {
    const span = document.createElement('span');
    span.className = className ? `term-inline ${className}` : 'term-inline';
    span.textContent = text;
    this.outputEl.appendChild(span);
  }

  private appendHtmlBlock(html: string, className?: string): void {
    const div = document.createElement('div');
    div.className = className ? `term-block ${className}` : 'term-block';
    div.innerHTML = html;
    this.outputEl.appendChild(div);
  }

  private async appendMarkdownBlock(html: string, sourcePath: string, meta?: VfsFileMeta): Promise<void> {
    this.scrollToTop();

    if (meta?.ascii) {
      const hero = document.createElement('div');
      hero.className = 'md-ascii-hero';
      hero.setAttribute('data-source', sourcePath);
      this.outputEl.appendChild(hero);

      const mounted = mountAsciiArt(hero, meta.ascii, { defaultEffect: 'type' });
      this.asciiIntroCleanups.push(mounted.stop);
      this.scrollToTop();

      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const waitMs = reduced ? 0 : mounted.introDurationMs;

      if (waitMs > 0) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            if (this.skipAsciiIntro === finish) {
              this.skipAsciiIntro = null;
            }
            resolve();
          };
          const timer = window.setTimeout(finish, waitMs);
          this.skipAsciiIntro = finish;
        });
      }
    }

    const wrapper = document.createElement('article');
    wrapper.className = 'md-rendered';
    wrapper.setAttribute('data-source', sourcePath);
    wrapper.innerHTML = html;
    this.outputEl.appendChild(wrapper);
    this.sandbox.hydrateArticle(wrapper);
    this.scrollToTop();
  }

  private clearAsciiIntros(): void {
    if (this.skipAsciiIntro) {
      this.skipAsciiIntro();
    }
    for (const stop of this.asciiIntroCleanups) {
      try {
        stop();
      } catch {
        // ignore
      }
    }
    this.asciiIntroCleanups = [];
  }

  private clearScreen(): void {
    this.clearAsciiIntros();
    this.sandbox.stopAll();
    this.outputEl.innerHTML = '';
    this.scrollToTop();
  }

  private scrollToTop(): void {
    window.requestAnimationFrame(() => {
      this.container.scrollTop = 0;
    });
  }

  private scrollToBottom(): void {
    window.requestAnimationFrame(() => {
      this.container.scrollTop = this.container.scrollHeight;
    });
  }

  private updateTitle(): void {
    document.title = `${this.config.user}@${this.config.host}: ${this.vfs.cwd}`;
  }

  private pushHistory(cmd: string): void {
    if (this.history[this.history.length - 1] !== cmd) {
      this.history.push(cmd);
      if (this.history.length > MAX_HISTORY) {
        this.history = this.history.slice(-MAX_HISTORY);
      }
      safeStorageSet(STORAGE_HISTORY_KEY, JSON.stringify(this.history));
    }
  }

  private clearHistory(): void {
    this.history = [];
    safeStorageSet(STORAGE_HISTORY_KEY, '[]');
  }

  private loadHistory(): string[] {
    const raw = safeStorageGet(STORAGE_HISTORY_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private loadTheme(): string {
    const saved = safeStorageGet(STORAGE_THEME_KEY);
    if (saved && (AVAILABLE_THEMES as readonly string[]).includes(saved)) {
      return saved;
    }
    return this.config.defaultTheme;
  }

  private setTheme(theme: string): boolean {
    if (!(AVAILABLE_THEMES as readonly string[]).includes(theme)) {
      return false;
    }
    this.currentTheme = theme;
    this.applyTheme(theme);
    safeStorageSet(STORAGE_THEME_KEY, theme);
    this.emitStatus();
    return true;
  }

  private applyTheme(theme: string): void {
    document.documentElement.setAttribute('data-theme', theme);
  }
}
