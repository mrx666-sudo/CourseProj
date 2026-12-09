import type { AutoPilotStatus, VfsApi, VfsFile } from './types';

const IDLE_TRIGGER_MS = 2500;
const CYCLE_INTERVAL_MS = 5000;
const HTML_VIEW_MS = 5000;
const MOUSE_MOVE_THRESHOLD_PX = 8;

const NO_ARG_COMMANDS = [
  'ls',
  'tree',
  'pwd',
  'whoami',
  'uname',
  'date',
  'hostname',
  'help',
  'theme',
  'env',
];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom<T>(items: readonly T[], exclude?: T): T {
  if (items.length === 1) return items[0];
  const pool = exclude !== undefined ? items.filter((item) => item !== exclude) : items;
  const source = pool.length > 0 ? pool : items;
  return source[Math.floor(Math.random() * source.length)];
}

export interface AutoPilotHooks {
  vfs: VfsApi;
  isPromptEmpty: () => boolean;
  isAtBottom: () => boolean;
  isBusy: () => boolean;
  isWindowHidden: () => boolean;
  isHtmlViewerActive: () => boolean;
  setPromptBuffer: (text: string) => void;
  getPromptBuffer: () => string;
  executeCommand: (cmd: string) => Promise<void>;
  closeHtmlViewer: () => void;
  onRunningChange: (running: boolean) => void;
}

export class AutoPilot {
  private readonly hooks: AutoPilotHooks;
  private idleEnabled = true;
  private running = false;
  private runToken = 0;
  private idleTimer: number | null = null;
  private graceUntil = 0;
  private lastMouseX: number | null = null;
  private lastMouseY: number | null = null;
  private lastExecutedCmd = '';
  private executedCount = 0;

  constructor(hooks: AutoPilotHooks) {
    this.hooks = hooks;
    this.bindActivityListeners();
    this.scheduleIdleCheck();
  }

  getStatus(): AutoPilotStatus {
    return {
      running: this.running,
      idleEnabled: this.idleEnabled,
    };
  }

  setIdleEnabled(enabled: boolean): void {
    this.idleEnabled = enabled;
    if (!enabled) {
      this.clearIdleTimer();
      this.stop(true);
    } else {
      this.scheduleIdleCheck();
    }
  }

  /** Manually start the auto-demo loop (e.g., via `auto` command) */
  startManual(): void {
    this.idleEnabled = true;
    this.clearIdleTimer();
    this.graceUntil = Date.now() + 500;
    this.lastMouseX = null;
    this.lastMouseY = null;
    this.beginLoop();
  }

  /** Stop auto-demo loop immediately; optionally clear any ghost draft text */
  stop(clearDraft = true): void {
    const wasRunning = this.running;
    this.runToken++;
    this.running = false;

    if (wasRunning) {
      if (clearDraft && this.hooks.getPromptBuffer().length > 0) {
        this.hooks.setPromptBuffer('');
      }
      this.hooks.onRunningChange(false);
    }

    if (this.idleEnabled) {
      this.scheduleIdleCheck();
    }
  }

  /** Call when real terminal activity happens (e.g., user runs a command) */
  notifyActivity(): void {
    if (Date.now() < this.graceUntil) return;
    if (this.running) {
      this.stop(false);
      return;
    }
    if (this.idleEnabled) {
      this.scheduleIdleCheck();
    }
  }

  /** Reset idle countdown when the terminal viewport scrolls while not running */
  notifyScroll(): void {
    if (this.running || !this.idleEnabled) return;
    this.scheduleIdleCheck();
  }

  private bindActivityListeners(): void {
    const onUserInteraction = () => {
      if (Date.now() < this.graceUntil) return;
      if (this.running) {
        this.stop(true);
      } else if (this.idleEnabled) {
        this.scheduleIdleCheck();
      }
    };

    window.addEventListener('keydown', onUserInteraction, { capture: true });
    window.addEventListener('mousedown', onUserInteraction, { capture: true });
    window.addEventListener('wheel', onUserInteraction, { capture: true, passive: true });
    window.addEventListener('touchstart', onUserInteraction, { capture: true, passive: true });

    window.addEventListener(
      'mousemove',
      (e) => {
        if (Date.now() < this.graceUntil) {
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
          return;
        }
        if (this.lastMouseX === null || this.lastMouseY === null) {
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
          return;
        }
        const dist = Math.hypot(e.clientX - this.lastMouseX, e.clientY - this.lastMouseY);
        if (dist < MOUSE_MOVE_THRESHOLD_PX) {
          return;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        onUserInteraction();
      },
      { capture: true, passive: true },
    );

    // If user clicks inside an opened HTML iframe, window blurs to the iframe -> hand control back politely!
    window.addEventListener('blur', () => {
      if (!this.running || Date.now() < this.graceUntil) return;
      if (this.hooks.isHtmlViewerActive() && document.activeElement?.tagName === 'IFRAME') {
        this.stop(false);
      }
    });
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleCheck(): void {
    this.clearIdleTimer();
    if (!this.idleEnabled || this.running) return;

    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      if (!this.idleEnabled || this.running) return;

      // Only auto-start when terminal is idle, visible, scrolled to bottom, not viewing HTML, and prompt is empty
      if (
        this.hooks.isBusy() ||
        this.hooks.isWindowHidden() ||
        this.hooks.isHtmlViewerActive() ||
        !this.hooks.isPromptEmpty() ||
        !this.hooks.isAtBottom()
      ) {
        this.scheduleIdleCheck();
        return;
      }

      this.beginLoop();
    }, IDLE_TRIGGER_MS);
  }

  private beginLoop(): void {
    this.runToken++;
    const token = this.runToken;
    this.running = true;
    this.hooks.onRunningChange(true);
    void this.runLoop(token);
  }

  private isAlive(token: number): boolean {
    return this.running && this.runToken === token && !this.hooks.isWindowHidden();
  }

  private sleep(ms: number, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      const id = window.setTimeout(() => {
        resolve(this.isAlive(token));
      }, ms);
      // Fast-path check isn't needed on timer creation; cancellation checked on resolve
      void id;
    });
  }

  private async typeText(text: string, token: number): Promise<boolean> {
    let current = '';
    for (let i = 0; i < text.length; i++) {
      if (!this.isAlive(token)) return false;
      current += text[i];
      this.hooks.setPromptBuffer(current);
      const ch = text[i];
      const baseDelay = ch === ' ' || ch === '/' ? randInt(80, 145) : randInt(52, 108);
      if (!(await this.sleep(baseDelay, token))) return false;
    }
    return this.isAlive(token);
  }

  private async deleteText(text: string, token: number): Promise<boolean> {
    let current = text;
    while (current.length > 0) {
      if (!this.isAlive(token)) return false;
      current = current.slice(0, -1);
      this.hooks.setPromptBuffer(current);
      if (!(await this.sleep(randInt(28, 48), token))) return false;
    }
    return this.isAlive(token);
  }

  private collectCatCommands(): string[] {
    const files: VfsFile[] = [];
    this.hooks.vfs.walk(this.hooks.vfs.root, (node) => {
      if (node.type === 'file') {
        files.push(node);
      }
    });

    const cwd = this.hooks.vfs.cwd;
    const prefix = cwd === '~' ? '~/' : `${cwd}/`;

    return files.map((file) => {
      const displayPath = file.path.startsWith(prefix) ? file.path.slice(prefix.length) : file.path;
      const safePath = /\s/.test(displayPath) ? `"${displayPath}"` : displayPath;
      return `cat ${safePath}`;
    });
  }

  private pickDemoCommand(exclude?: string): string {
    const catCmds = this.collectCatCommands();
    // Periodically tidy the screen every ~6 auto commands so viewport stays crisp
    if (this.executedCount > 0 && this.executedCount % 6 === 0 && exclude !== 'clear') {
      return 'clear';
    }

    const useCat = catCmds.length > 0 && Math.random() < 0.6;
    if (useCat) {
      return pickRandom(catCmds, exclude);
    }
    return pickRandom(NO_ARG_COMMANDS, exclude);
  }

  private async runLoop(token: number): Promise<void> {
    while (this.isAlive(token)) {
      // Wait if a command is currently executing
      if (this.hooks.isBusy()) {
        if (!(await this.sleep(200, token))) return;
        continue;
      }

      // Phase 1: Hesitation drafts — type -> ~0.5s -> delete, repeated randomly 2–3 times
      const hesitations = randInt(2, 3);
      let lastDraft = this.lastExecutedCmd;

      for (let h = 0; h < hesitations; h++) {
        if (!this.isAlive(token)) return;
        const draftCmd = this.pickDemoCommand(lastDraft);
        lastDraft = draftCmd;

        if (!(await this.typeText(draftCmd, token))) return;
        if (!(await this.sleep(randInt(460, 620), token))) return;
        if (!(await this.deleteText(draftCmd, token))) return;
        if (!(await this.sleep(randInt(220, 360), token))) return;
      }

      // Phase 2: Type and actually execute one command
      if (!this.isAlive(token)) return;
      const finalCmd = this.pickDemoCommand(lastDraft);
      this.lastExecutedCmd = finalCmd;

      if (!(await this.typeText(finalCmd, token))) return;
      if (!(await this.sleep(randInt(280, 420), token))) return;
      if (!this.isAlive(token)) return;

      // Clear buffer right before programmatic execution (executeInput echoes the prompt + command)
      this.hooks.setPromptBuffer('');
      this.executedCount++;

      // Brief grace window so programmatic focus changes don't self-cancel
      this.graceUntil = Date.now() + 350;
      await this.hooks.executeCommand(finalCmd);
      if (!this.isAlive(token)) return;

      // Special handling for HTML files: view for ~5s, then auto-ESC back to terminal!
      if (this.hooks.isHtmlViewerActive()) {
        if (!(await this.sleep(HTML_VIEW_MS, token))) return;
        if (!this.isAlive(token)) return;

        this.graceUntil = Date.now() + 350;
        this.hooks.closeHtmlViewer();

        // Short pause back in terminal before starting next hesitation cycle
        if (!(await this.sleep(1500, token))) return;
      } else {
        // Normal command: wait ~5s between cycles
        if (!(await this.sleep(CYCLE_INTERVAL_MS, token))) return;
      }
    }
  }
}
