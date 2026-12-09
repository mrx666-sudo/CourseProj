export type WindowState = 'normal' | 'maximized' | 'minimized' | 'closed';

export interface WindowStatusSnapshot {
  user: string;
  host: string;
  cwd: string;
  itemCount: number;
  theme: string;
  exitCode: number;
  autoRunning: boolean;
}

export interface WindowManagerHooks {
  onFocusTerminal: () => void;
  onBlurTerminal: () => void;
  onCycleTheme: () => void;
  isHtmlViewerActive: () => boolean;
}

const MIN_WIDTH = 460;
const MIN_HEIGHT = 320;

export class WindowManager {
  private readonly winEl: HTMLElement;
  private readonly titlebarEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly themeBtn: HTMLButtonElement;
  private readonly themeLabelEl: HTMLElement;
  private readonly statusModeEl: HTMLElement;
  private readonly statusCwdEl: HTMLElement;
  private readonly statusCountEl: HTMLElement;
  private readonly statusHintEl: HTMLElement | null;
  private readonly dockEl: HTMLButtonElement;
  private readonly dockLabelEl: HTMLElement;
  private readonly resizeHandle: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly minBtn: HTMLButtonElement;
  private readonly maxBtn: HTMLButtonElement;
  private readonly hooks: WindowManagerHooks;

  private state: WindowState = 'normal';
  private prevStateBeforeMin: 'normal' | 'maximized' = 'normal';
  private titleOverride: string | null = null;
  private lastDefaultTitle = 'visitor@terminal — ~';
  private fxTimer: number | null = null;

  // Floating offset relative to centered position
  private offsetX = 0;
  private offsetY = 0;
  private customWidth: number | null = null;
  private customHeight: number | null = null;

  constructor(hooks: WindowManagerHooks) {
    this.hooks = hooks;

    const getEl = <T extends HTMLElement>(id: string): T => {
      const el = document.getElementById(id) as T | null;
      if (!el) throw new Error(`Missing window DOM element: #${id}`);
      return el;
    };

    this.winEl = getEl('term-window');
    this.titlebarEl = getEl('window-titlebar');
    this.titleEl = getEl('window-title');
    this.themeBtn = getEl('win-theme-btn');
    this.themeLabelEl = getEl('win-theme-label');
    this.statusModeEl = getEl('status-mode');
    this.statusCwdEl = getEl('status-cwd');
    this.statusCountEl = getEl('status-count');
    this.statusHintEl = document.querySelector('.status-hint');
    this.dockEl = getEl('desktop-dock');
    this.dockLabelEl = getEl('dock-label');
    this.resizeHandle = getEl('win-resize');
    this.closeBtn = getEl('win-close');
    this.minBtn = getEl('win-minimize');
    this.maxBtn = getEl('win-maximize');

    this.bindControls();
    this.bindDrag();
    this.bindResize();
    this.playEntrance();
  }

  updateStatus(snapshot: WindowStatusSnapshot): void {
    this.lastDefaultTitle = `${snapshot.user}@${snapshot.host} — ${snapshot.cwd}`;
    this.titleEl.textContent = this.titleOverride ?? this.lastDefaultTitle;
    this.themeLabelEl.textContent = snapshot.theme;
    this.statusCwdEl.textContent = snapshot.cwd;
    this.statusCountEl.textContent = `${snapshot.itemCount} item${snapshot.itemCount === 1 ? '' : 's'}`;
    this.statusModeEl.textContent = snapshot.autoRunning ? 'AUTO' : 'htmlsh';
    this.statusModeEl.classList.toggle('is-auto', snapshot.autoRunning);
    this.statusModeEl.classList.toggle('is-error', !snapshot.autoRunning && snapshot.exitCode !== 0);
    if (this.statusHintEl) {
      this.statusHintEl.textContent = snapshot.autoRunning
        ? '自动演示中 · 移动鼠标或按键接管'
        : 'Tab补全 · Ctrl+R搜索 · help';
    }

    if (this.state === 'minimized') {
      this.dockLabelEl.textContent = `${snapshot.user}@${snapshot.host}: ${snapshot.cwd}`;
    } else if (this.state === 'closed') {
      this.dockLabelEl.textContent = 'Open Terminal';
    }
  }

  setTitleOverride(title: string | null): void {
    this.titleOverride = title;
    this.titleEl.textContent = title ?? this.lastDefaultTitle;
  }

  triggerFx(fx: 'shake' | 'glitch' | 'pulse'): void {
    const cls = `fx-${fx}`;
    this.winEl.classList.remove('fx-shake', 'fx-glitch', 'fx-pulse');
    // Force reflow so rapid consecutive calls replay the animation cleanly
    void this.winEl.offsetWidth;
    this.winEl.classList.add(cls);
    if (this.fxTimer !== null) {
      window.clearTimeout(this.fxTimer);
    }
    this.fxTimer = window.setTimeout(() => {
      this.winEl.classList.remove(cls);
      this.fxTimer = null;
    }, 650);
  }

  setMaximized(maximized: boolean): void {
    this.setState(maximized ? 'maximized' : 'normal');
  }

  getState(): WindowState {
    return this.state;
  }

  toggleMaximize(): void {
    if (this.state === 'maximized') {
      this.setState('normal');
    } else {
      this.setState('maximized');
    }
  }

  minimize(): void {
    if (this.state === 'minimized' || this.state === 'closed') return;
    this.prevStateBeforeMin = this.state === 'maximized' ? 'maximized' : 'normal';
    this.setState('minimized');
  }

  close(): void {
    if (this.state === 'closed') return;
    this.prevStateBeforeMin = 'normal';
    this.setState('closed');
  }

  restore(): void {
    if (this.state === 'normal' || this.state === 'maximized') {
      this.hooks.onFocusTerminal();
      return;
    }
    this.setState(this.prevStateBeforeMin);
  }

  resetGeometry(): void {
    this.offsetX = 0;
    this.offsetY = 0;
    this.customWidth = null;
    this.customHeight = null;
    this.applyGeometry();
    if (this.state !== 'normal') {
      this.setState('normal');
    }
  }

  private playEntrance(): void {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        this.winEl.classList.remove('is-entering');
      });
    });
  }

  private setState(next: WindowState): void {
    this.state = next;
    this.winEl.classList.toggle('is-maximized', next === 'maximized');
    this.winEl.classList.toggle('is-minimized', next === 'minimized');
    this.winEl.classList.toggle('is-closed', next === 'closed');

    const hiddenInDock = next === 'minimized' || next === 'closed';
    this.dockEl.hidden = !hiddenInDock;
    this.dockEl.classList.toggle('is-visible', hiddenInDock);

    if (next === 'minimized') {
      this.dockLabelEl.textContent = this.titleEl.textContent || 'Terminal';
      this.hooks.onBlurTerminal();
    } else if (next === 'closed') {
      this.dockLabelEl.textContent = 'Open Terminal';
      this.hooks.onBlurTerminal();
    } else {
      this.applyGeometry();
      this.hooks.onFocusTerminal();
    }
  }

  private applyGeometry(): void {
    if (this.state === 'maximized') {
      this.winEl.style.removeProperty('--win-x');
      this.winEl.style.removeProperty('--win-y');
      this.winEl.style.removeProperty('width');
      this.winEl.style.removeProperty('height');
      return;
    }

    this.winEl.style.setProperty('--win-x', `${Math.round(this.offsetX)}px`);
    this.winEl.style.setProperty('--win-y', `${Math.round(this.offsetY)}px`);
    if (this.customWidth !== null) {
      this.winEl.style.width = `${Math.round(this.customWidth)}px`;
    } else {
      this.winEl.style.removeProperty('width');
    }
    if (this.customHeight !== null) {
      this.winEl.style.height = `${Math.round(this.customHeight)}px`;
    } else {
      this.winEl.style.removeProperty('height');
    }
  }

  private bindControls(): void {
    this.closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });

    this.minBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.minimize();
    });

    this.maxBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMaximize();
    });

    this.themeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hooks.onCycleTheme();
      this.hooks.onFocusTerminal();
    });

    this.dockEl.addEventListener('click', () => {
      this.restore();
    });

    this.titlebarEl.addEventListener('dblclick', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) return;
      this.toggleMaximize();
    });

    // Press Enter when window is minimized/closed to smoothly reopen
    window.addEventListener('keydown', (e) => {
      if (this.hooks.isHtmlViewerActive()) return;
      if ((this.state === 'minimized' || this.state === 'closed') && e.key === 'Enter') {
        e.preventDefault();
        this.restore();
      }
    });

    // Keep dragged window inside bounds on viewport resize
    window.addEventListener('resize', () => {
      if (this.state === 'normal') {
        this.clampOffsets();
        this.applyGeometry();
      }
    });
  }

  private bindDrag(): void {
    let dragging = false;
    let startPointerX = 0;
    let startPointerY = 0;
    let startOffsetX = 0;
    let startOffsetY = 0;

    this.titlebarEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.state !== 'normal') return;
      if (window.innerWidth <= 680) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) return;

      dragging = true;
      startPointerX = e.clientX;
      startPointerY = e.clientY;
      startOffsetX = this.offsetX;
      startOffsetY = this.offsetY;

      this.winEl.classList.add('is-dragging');
      this.titlebarEl.setPointerCapture(e.pointerId);
    });

    this.titlebarEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.offsetX = startOffsetX + (e.clientX - startPointerX);
      this.offsetY = startOffsetY + (e.clientY - startPointerY);
      this.clampOffsets();
      this.applyGeometry();
    });

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      this.winEl.classList.remove('is-dragging');
      if (this.titlebarEl.hasPointerCapture(e.pointerId)) {
        this.titlebarEl.releasePointerCapture(e.pointerId);
      }
    };

    this.titlebarEl.addEventListener('pointerup', endDrag);
    this.titlebarEl.addEventListener('pointercancel', endDrag);
  }

  private bindResize(): void {
    let resizing = false;
    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;

    this.resizeHandle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.state !== 'normal') return;
      if (window.innerWidth <= 680) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = this.winEl.getBoundingClientRect();
      resizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startWidth = rect.width;
      startHeight = rect.height;

      this.winEl.classList.add('is-dragging');
      this.resizeHandle.setPointerCapture(e.pointerId);
    });

    this.resizeHandle.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      // Since window is flex-centered, pulling bottom-right expands symmetrically if we multiply by 2,
      // OR we adjust offset by half the delta so top-left stays anchored! Anchoring top-left feels way more natural!
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const maxW = window.innerWidth - 24;
      const maxH = window.innerHeight - 24;

      const nextW = Math.min(maxW, Math.max(MIN_WIDTH, startWidth + dx));
      const nextH = Math.min(maxH, Math.max(MIN_HEIGHT, startHeight + dy));

      const prevW = this.customWidth ?? startWidth;
      const prevH = this.customHeight ?? startHeight;

      this.customWidth = nextW;
      this.customHeight = nextH;
      this.offsetX += (nextW - prevW) / 2;
      this.offsetY += (nextH - prevH) / 2;
      this.clampOffsets();
      this.applyGeometry();
    });

    const endResize = (e: PointerEvent) => {
      if (!resizing) return;
      resizing = false;
      this.winEl.classList.remove('is-dragging');
      if (this.resizeHandle.hasPointerCapture(e.pointerId)) {
        this.resizeHandle.releasePointerCapture(e.pointerId);
      }
    };

    this.resizeHandle.addEventListener('pointerup', endResize);
    this.resizeHandle.addEventListener('pointercancel', endResize);
  }

  private clampOffsets(): void {
    const rect = this.winEl.getBoundingClientRect();
    const maxX = Math.max(0, (window.innerWidth - Math.min(rect.width, window.innerWidth)) / 2 + rect.width * 0.35);
    const maxY = Math.max(0, (window.innerHeight - Math.min(rect.height, window.innerHeight)) / 2);
    const minY = -maxY;
    this.offsetX = Math.max(-maxX, Math.min(maxX, this.offsetX));
    this.offsetY = Math.max(minY, Math.min(maxY, this.offsetY));
  }
}
