import './styles/terminal.css';
import './styles/viewer.css';
import { buildTime, vfsRoot } from 'virtual:vfs';
import { TerminalEngine } from './engine/terminal';

const container = document.getElementById('terminal');
if (!container) {
  throw new Error('Missing #terminal root element');
}

new TerminalEngine({
  container,
  vfsRoot,
  buildTime,
  config: {
    user: 'visitor',
    host: 'terminal',
    defaultTheme: 'tokyo-night',
  },
});
