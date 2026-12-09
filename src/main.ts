import './styles/terminal.css';
import './styles/window.css';
import './styles/viewer.css';
import { buildTime, vfsRoot } from 'virtual:vfs';
import { TerminalEngine } from './engine/terminal';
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
  },
  onStatusChange: (info) => windowManager.updateStatus(info),
  isWindowHidden: () => {
    const st = windowManager.getState();
    return st === 'minimized' || st === 'closed';
  },
});

windowManager.updateStatus(engine.getStatus());
