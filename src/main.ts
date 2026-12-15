import './styles/terminal.css';
import './styles/window.css';
import './styles/viewer.css';
import { buildTime, vfsRoot } from 'virtual:vfs';
import { TerminalEngine } from './engine/terminal';
import type { VfsDir } from './engine/types';
import { WindowManager } from './engine/window-manager';

const container = document.getElementById('terminal');
if (!container) {
  throw new Error('Missing #terminal root element');
}

let engine: TerminalEngine | null = null;

const windowManager = new WindowManager({
  onFocusTerminal: () => engine?.focus(),
  onBlurTerminal: () => engine?.blur(),
  onCycleTheme: () => {
    engine?.cycleTheme();
  },
  isHtmlViewerActive: () => engine?.isHtmlViewerActive() ?? false,
});

engine = new TerminalEngine({
  container,
  vfsRoot,
  buildTime,
  config: {
    user: 'visitor',
    host: 'terminal',
    defaultTheme: 'tokyo-night',
    startupFile: '~/projects/overview.md',
  },
  onStatusChange: (info) => windowManager.updateStatus(info),
  isWindowHidden: () => {
    const st = windowManager.getState();
    return st === 'minimized' || st === 'closed';
  },
  windowBridge: {
    setTitleOverride: (title) => windowManager.setTitleOverride(title),
    triggerFx: (fx) => windowManager.triggerFx(fx),
    maximize: () => windowManager.setMaximized(true),
    restore: () => windowManager.setMaximized(false),
    reset: () => windowManager.resetGeometry(),
  },
});

windowManager.updateStatus(engine.getStatus());

if (import.meta.hot) {
  import.meta.hot.on(
    'vfs:update',
    (payload: { tree: VfsDir; changedPath: string; buildTime: string }) => {
      engine?.applyHmrVfsUpdate(payload.tree, payload.changedPath, payload.buildTime);
    },
  );
}
