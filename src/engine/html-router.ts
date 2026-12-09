import type { VfsApi, VfsFile } from './types';

const HASH_PREFIX = '#/view/';

export interface HtmlRouterCallbacks {
  onClose?: () => void;
  onUserInteract?: () => void;
}

export class HtmlRouter {
  private readonly container: HTMLElement;
  private frame: HTMLIFrameElement;
  private readonly pathLabel: HTMLElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly vfs: VfsApi;
  private readonly callbacks: HtmlRouterCallbacks;
  private isOpen = false;
  private currentPath: string | null = null;

  constructor(vfs: VfsApi, callbacks: HtmlRouterCallbacks = {}) {
    this.vfs = vfs;
    this.callbacks = callbacks;

    const container = document.getElementById('html-viewer');
    const frame = document.getElementById('viewer-frame') as HTMLIFrameElement | null;
    const pathLabel = document.getElementById('viewer-path');
    const backBtn = document.getElementById('viewer-back') as HTMLButtonElement | null;

    if (!container || !frame || !pathLabel || !backBtn) {
      throw new Error('HTML viewer DOM elements missing from index.html');
    }

    this.container = container;
    this.frame = frame;
    this.pathLabel = pathLabel;
    this.backBtn = backBtn;

    this.backBtn.addEventListener('click', () => this.close());
    window.addEventListener('hashchange', () => this.syncFromHash());
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    window.addEventListener('message', (e) => {
      if (!this.isOpen || e.source !== this.frame.contentWindow) return;
      if (e.data === 'htmlterminal:close') {
        this.close();
      } else if (e.data === 'htmlterminal:interact') {
        this.callbacks.onUserInteract?.();
      }
    });
  }

  /** Sync initial URL hash (e.g., direct visit to #/view/~/projects/demo.html) */
  initFromHash(): void {
    this.syncFromHash();
  }

  get active(): boolean {
    return this.isOpen;
  }

  open(file: VfsFile): void {
    const targetHash = `${HASH_PREFIX}${encodeURIComponent(file.path)}`;
    this.showFile(file);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }

  close(): void {
    if (!this.isOpen) return;
    if (window.location.hash.startsWith(HASH_PREFIX)) {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.hash = '';
      }
    }
    this.hide();
  }

  private syncFromHash(): void {
    const hash = window.location.hash;
    if (!hash.startsWith(HASH_PREFIX)) {
      if (this.isOpen) {
        this.hide();
      }
      return;
    }

    const rawPath = decodeURIComponent(hash.slice(HASH_PREFIX.length));
    const node = this.vfs.getNode(rawPath);
    if (node && node.type === 'file' && node.kind === 'html') {
      this.showFile(node);
    } else {
      this.hide();
    }
  }

  private showFile(file: VfsFile): void {
    if (this.isOpen && this.currentPath === file.path) {
      return;
    }

    this.isOpen = true;
    this.currentPath = file.path;
    this.pathLabel.textContent = file.path;

    // Unhide container BEFORE creating/loading the iframe so Chromium attaches its browsing context cleanly
    this.container.hidden = false;
    this.container.setAttribute('aria-hidden', 'false');
    document.body.classList.add('viewer-open');
    document.title = `${file.name} — HTMLTerminal`;

    const escBridge = `<script>(function(){var notified=false;function notify(){if(!notified){notified=true;window.parent.postMessage('htmlterminal:interact','*');}}window.addEventListener('keydown',function(e){if(e.key==='Escape'){window.parent.postMessage('htmlterminal:close','*');}else{notify();}});window.addEventListener('pointerdown',notify,{passive:true});window.addEventListener('wheel',notify,{passive:true});})();</script>`;
    const htmlWithBridge = /<\/body>/i.test(file.raw)
      ? file.raw.replace(/<\/body>/i, `${escBridge}</body>`)
      : `${file.raw}${escBridge}`;

    const freshFrame = document.createElement('iframe');
    freshFrame.id = 'viewer-frame';
    freshFrame.className = 'viewer-frame';
    freshFrame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-modals');
    freshFrame.title = file.name;
    freshFrame.srcdoc = htmlWithBridge;

    this.frame.replaceWith(freshFrame);
    this.frame = freshFrame;
  }

  private hide(): void {
    this.isOpen = false;
    this.currentPath = null;
    this.container.hidden = true;
    this.container.setAttribute('aria-hidden', 'true');
    this.frame.removeAttribute('srcdoc');
    document.body.classList.remove('viewer-open');
    this.callbacks.onClose?.();
  }
}
