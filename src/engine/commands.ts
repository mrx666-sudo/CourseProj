import type { CommandContext, CommandDefinition, VfsDir, VfsNode } from './types';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatSize(bytes: number, human: boolean): string {
  if (!human) return String(bytes);
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

function formatMtime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--- -- --:--';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[d.getMonth()];
  const day = String(d.getDate()).padStart(2, ' ');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${mon} ${day} ${hh}:${mm}`;
}

function nodeClass(node: VfsNode): string {
  if (node.type === 'dir') return 'vfs-dir';
  if (node.kind === 'html') return 'vfs-html';
  if (node.kind === 'markdown') return 'vfs-md';
  return 'vfs-file';
}

function formatNodeHtml(node: VfsNode): string {
  const cls = nodeClass(node);
  const suffix = node.type === 'dir' ? '/' : '';
  return `<span class="${cls}">${escapeHtml(node.name)}${suffix}</span>`;
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, 'i');
}

function createLsCommand(): CommandDefinition {
  return {
    name: 'ls',
    aliases: ['ll', 'dir'],
    summary: 'List directory contents',
    usage: 'ls [-a] [-l] [-h] [-1] [path...]',
    execute(ctx) {
      let showHidden = false;
      let longFormat = ctx.rawCommand.startsWith('ll');
      let human = false;
      let onePerLine = false;
      const targets: string[] = [];

      for (const arg of ctx.args) {
        if (arg.startsWith('-') && arg.length > 1) {
          for (const flag of arg.slice(1)) {
            if (flag === 'a') showHidden = true;
            else if (flag === 'l') longFormat = true;
            else if (flag === 'h') human = true;
            else if (flag === '1') onePerLine = true;
            else {
              ctx.writeError(`ls: invalid option -- '${flag}'`);
              return 1;
            }
          }
        } else {
          targets.push(arg);
        }
      }

      const paths = targets.length > 0 ? targets : [ctx.vfs.cwd];
      let exitCode = 0;

      paths.forEach((rawTarget, idx) => {
        const node = ctx.vfs.getNode(rawTarget);
        if (!node) {
          ctx.writeError(`ls: cannot access '${rawTarget}': No such file or directory`);
          exitCode = 1;
          return;
        }

        if (paths.length > 1 && node.type === 'dir') {
          if (idx > 0) ctx.writeln();
          ctx.writeln(`${rawTarget}:`);
        }

        const entries: VfsNode[] =
          node.type === 'dir' ? (ctx.vfs.listDir(node.path, showHidden) ?? []) : [node];

        if (entries.length === 0) {
          return;
        }

        if (ctx.isPipedOut) {
          for (const entry of entries) {
            const suffix = entry.type === 'dir' ? '/' : '';
            ctx.writeln(`${entry.name}${suffix}`);
          }
          return;
        }

        if (longFormat) {
          const rows = entries.map((entry) => {
            const perms = entry.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--';
            const links = entry.type === 'dir' ? String(Object.keys(entry.children).length + 2) : '1';
            const size = entry.type === 'dir' ? formatSize(4096, human) : formatSize(entry.size, human);
            const mtime = formatMtime(entry.mtime);
            return { perms, links, size, mtime, entry };
          });

          const maxLinks = Math.max(...rows.map((r) => r.links.length));
          const maxSize = Math.max(...rows.map((r) => r.size.length));

          const html = rows
            .map((r) => {
              const meta = `${r.perms} ${r.links.padStart(maxLinks)} ${ctx.config.user} ${r.size.padStart(maxSize)} ${r.mtime}`;
              return `<div class="ls-long-row"><span class="term-muted">${escapeHtml(meta)}</span> ${formatNodeHtml(r.entry)}</div>`;
            })
            .join('');
          ctx.writeHtml(html, 'ls-long');
        } else if (onePerLine) {
          const html = entries.map((e) => `<div>${formatNodeHtml(e)}</div>`).join('');
          ctx.writeHtml(html);
        } else {
          const html = entries.map((e) => `<span class="ls-grid-item">${formatNodeHtml(e)}</span>`).join('');
          ctx.writeHtml(html, 'ls-grid');
        }
      });

      return exitCode;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function createCdCommand(): CommandDefinition {
  return {
    name: 'cd',
    summary: 'Change the current directory',
    usage: 'cd [dir | - | ~]',
    execute(ctx) {
      const target = ctx.args[0] ?? '~';
      const result = ctx.vfs.setCwd(target);
      if (!result.ok) {
        ctx.writeError(result.error);
        return 1;
      }
      if (target === '-') {
        ctx.writeln(result.cwd);
      }
      return 0;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, true);
    },
  };
}

function createPwdCommand(): CommandDefinition {
  return {
    name: 'pwd',
    summary: 'Print current working directory',
    usage: 'pwd',
    execute(ctx) {
      ctx.writeln(ctx.vfs.cwd);
      return 0;
    },
  };
}

function createCatCommand(): CommandDefinition {
  return {
    name: 'cat',
    summary: 'Render Markdown, route to HTML page, or print file contents',
    usage: 'cat [-n] [--raw] <file...>',
    async execute(ctx) {
      let lineNumbers = false;
      let rawMode = false;
      const files: string[] = [];

      for (const arg of ctx.args) {
        if (arg === '-n') lineNumbers = true;
        else if (arg === '--raw' || arg === '-r') rawMode = true;
        else if (arg.startsWith('-') && arg.length > 1) {
          ctx.writeError(`cat: invalid option -- '${arg}'`);
          return 1;
        } else {
          files.push(arg);
        }
      }

      // Support reading from stdin when piped: `echo hi | cat -n`
      if (files.length === 0) {
        if (ctx.stdin !== null) {
          printPlainWithOptions(ctx, ctx.stdin, lineNumbers);
          return 0;
        }
        ctx.writeError('cat: missing file operand\nTry \'cat README.md\' or \'ls\' to see available files.');
        return 1;
      }

      let exitCode = 0;
      let clearedForMarkdown = false;

      for (const target of files) {
        const node = ctx.vfs.getNode(target);
        if (!node) {
          ctx.writeError(`cat: ${target}: No such file or directory`);
          exitCode = 1;
          continue;
        }
        if (node.type === 'dir') {
          ctx.writeError(`cat: ${target}: Is a directory`);
          exitCode = 1;
          continue;
        }

        // Piped output or explicit raw/line-number mode always emits plain text
        if (ctx.isPipedOut || rawMode || lineNumbers) {
          printPlainWithOptions(ctx, node.raw, lineNumbers);
          continue;
        }

        // HTML file -> auto-route to the HTML viewer!
        if (node.kind === 'html') {
          ctx.writeln(`Routing to ${node.path} ...`, 'term-accent');
          ctx.openHtml(node);
          continue;
        }

        // Markdown file -> auto-clear first, then render ASCII intro (if meta.ascii) + centered Markdown
        if (node.kind === 'markdown' && node.html !== undefined) {
          if (!clearedForMarkdown) {
            ctx.clear();
            clearedForMarkdown = true;
          }
          await ctx.writeMarkdown(node.html, node.path, node.meta);
          continue;
        }

        // Plain text fallback
        ctx.writeln(node.raw);
      }

      return exitCode;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function printPlainWithOptions(ctx: CommandContext, content: string, lineNumbers: boolean): void {
  if (!lineNumbers) {
    ctx.write(content.endsWith('\n') ? content : `${content}\n`);
    return;
  }
  const lines = content.replace(/\r?\n$/, '').split(/\r?\n/);
  const width = Math.max(4, String(lines.length).length);
  const formatted = lines.map((line, i) => `${String(i + 1).padStart(width)}  ${line}`).join('\n');
  ctx.writeln(formatted);
}

function createOpenCommand(): CommandDefinition {
  return {
    name: 'open',
    summary: 'Open an HTML/Markdown file or external URL',
    usage: 'open <file | url>',
    async execute(ctx) {
      const target = ctx.args[0];
      if (!target) {
        ctx.writeError('open: missing operand');
        return 1;
      }
      if (/^https?:\/\//i.test(target)) {
        window.open(target, '_blank', 'noopener,noreferrer');
        ctx.writeln(`Opened ${target}`, 'term-muted');
        return 0;
      }
      const node = ctx.vfs.getNode(target);
      if (!node) {
        ctx.writeError(`open: ${target}: No such file or directory`);
        return 1;
      }
      if (node.type === 'dir') {
        ctx.writeError(`open: ${target}: Is a directory`);
        return 1;
      }
      if (node.kind === 'html') {
        ctx.writeln(`Routing to ${node.path} ...`, 'term-accent');
        ctx.openHtml(node);
        return 0;
      }
      if (node.kind === 'markdown' && node.html !== undefined) {
        ctx.clear();
        await ctx.writeMarkdown(node.html, node.path, node.meta);
        return 0;
      }
      ctx.writeln(node.raw);
      return 0;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function createTreeCommand(): CommandDefinition {
  return {
    name: 'tree',
    summary: 'List contents of directories in a tree-like format',
    usage: 'tree [-a] [path]',
    execute(ctx) {
      let showHidden = false;
      let target = ctx.vfs.cwd;

      for (const arg of ctx.args) {
        if (arg === '-a') showHidden = true;
        else if (!arg.startsWith('-')) target = arg;
      }

      const rootNode = ctx.vfs.getNode(target);
      if (!rootNode) {
        ctx.writeError(`tree: ${target}: No such file or directory`);
        return 1;
      }
      if (rootNode.type !== 'dir') {
        ctx.writeln(rootNode.name);
        return 0;
      }

      let dirCount = 0;
      let fileCount = 0;
      const lines: string[] = [];

      const renderDir = (dir: VfsDir, prefix: string) => {
        const entries = ctx.vfs.listDir(dir.path, showHidden) ?? [];
        entries.forEach((entry, idx) => {
          const isLast = idx === entries.length - 1;
          const branch = isLast ? '└── ' : '├── ';
          if (entry.type === 'dir') dirCount++;
          else fileCount++;

          if (ctx.isPipedOut) {
            lines.push(`${prefix}${branch}${entry.name}${entry.type === 'dir' ? '/' : ''}`);
          } else {
            lines.push(
              `<span class="term-muted">${escapeHtml(prefix + branch)}</span>${formatNodeHtml(entry)}`,
            );
          }

          if (entry.type === 'dir') {
            renderDir(entry, prefix + (isLast ? '    ' : '│   '));
          }
        });
      };

      if (ctx.isPipedOut) {
        lines.push(target);
        renderDir(rootNode, '');
        lines.push('');
        lines.push(`${dirCount} directories, ${fileCount} files`);
        ctx.writeln(lines.join('\n'));
      } else {
        lines.push(`<span class="vfs-dir">${escapeHtml(rootNode.path)}</span>`);
        renderDir(rootNode, '');
        lines.push('');
        lines.push(`<span class="term-muted">${dirCount} directories, ${fileCount} files</span>`);
        ctx.writeHtml(lines.map((l) => `<div>${l || '&nbsp;'}</div>`).join(''));
      }

      return 0;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, true);
    },
  };
}

function createFindCommand(): CommandDefinition {
  return {
    name: 'find',
    summary: 'Search for files in the virtual filesystem',
    usage: 'find [path] [-name pattern]',
    execute(ctx) {
      let startPath = ctx.vfs.cwd;
      let namePattern: RegExp | null = null;

      for (let i = 0; i < ctx.args.length; i++) {
        const arg = ctx.args[i];
        if (arg === '-name' && ctx.args[i + 1]) {
          namePattern = globToRegex(ctx.args[++i]);
        } else if (!arg.startsWith('-')) {
          startPath = arg;
        }
      }

      const startNode = ctx.vfs.getNode(startPath);
      if (!startNode) {
        ctx.writeError(`find: '${startPath}': No such file or directory`);
        return 1;
      }

      const matches: string[] = [];
      const check = (node: VfsNode) => {
        if (!namePattern || namePattern.test(node.name)) {
          matches.push(node.path);
        }
      };

      check(startNode);
      if (startNode.type === 'dir') {
        ctx.vfs.walk(startNode, (node) => check(node));
      }

      if (matches.length > 0) {
        ctx.writeln(matches.join('\n'));
      }
      return 0;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function createGrepCommand(): CommandDefinition {
  return {
    name: 'grep',
    summary: 'Print lines matching a pattern',
    usage: 'grep [-i] [-n] [-r] <pattern> [file...]',
    execute(ctx) {
      let ignoreCase = false;
      let lineNumbers = false;
      let recursive = false;
      const positional: string[] = [];

      for (const arg of ctx.args) {
        if (arg.startsWith('-') && arg.length > 1) {
          for (const ch of arg.slice(1)) {
            if (ch === 'i') ignoreCase = true;
            else if (ch === 'n') lineNumbers = true;
            else if (ch === 'r' || ch === 'R') recursive = true;
            else {
              ctx.writeError(`grep: invalid option -- '${ch}'`);
              return 2;
            }
          }
        } else {
          positional.push(arg);
        }
      }

      const pattern = positional[0];
      if (!pattern) {
        ctx.writeError('Usage: grep [-i] [-n] [-r] <pattern> [file...]');
        return 2;
      }

      let regex: RegExp;
      try {
        regex = new RegExp(pattern, ignoreCase ? 'gi' : 'g');
      } catch {
        ctx.writeError(`grep: invalid regex '${pattern}'`);
        return 2;
      }

      const fileArgs = positional.slice(1);
      let matchCount = 0;

      const scanText = (text: string, label?: string) => {
        const lines = text.split(/\r?\n/);
        lines.forEach((line, idx) => {
          regex.lastIndex = 0;
          if (!regex.test(line)) return;
          matchCount++;
          const prefixParts: string[] = [];
          if (label) prefixParts.push(label);
          if (lineNumbers) prefixParts.push(String(idx + 1));
          const prefix = prefixParts.length > 0 ? `${prefixParts.join(':')}:` : '';

          if (ctx.isPipedOut) {
            ctx.writeln(`${prefix}${line}`);
          } else {
            regex.lastIndex = 0;
            let highlighted = '';
            let lastIdx = 0;
            let m: RegExpExecArray | null;
            while ((m = regex.exec(line)) !== null) {
              if (m[0].length === 0) {
                regex.lastIndex++;
                continue;
              }
              highlighted += escapeHtml(line.slice(lastIdx, m.index));
              highlighted += `<mark class="grep-match">${escapeHtml(m[0])}</mark>`;
              lastIdx = m.index + m[0].length;
            }
            highlighted += escapeHtml(line.slice(lastIdx));
            const prefixHtml = prefix ? `<span class="term-muted">${escapeHtml(prefix)}</span>` : '';
            ctx.writeHtml(`<div>${prefixHtml}${highlighted}</div>`);
          }
        });
      };

      if (fileArgs.length === 0) {
        if (ctx.stdin === null) {
          ctx.writeError('grep: missing file or piped input');
          return 2;
        }
        scanText(ctx.stdin);
        return matchCount > 0 ? 0 : 1;
      }

      const multiFile = fileArgs.length > 1 || recursive;
      for (const arg of fileArgs) {
        const node = ctx.vfs.getNode(arg);
        if (!node) {
          ctx.writeError(`grep: ${arg}: No such file or directory`);
          continue;
        }
        if (node.type === 'dir') {
          if (!recursive) {
            ctx.writeError(`grep: ${arg}: Is a directory (use -r to search recursively)`);
            continue;
          }
          ctx.vfs.walk(node, (child) => {
            if (child.type === 'file') {
              scanText(child.raw, child.path);
            }
          });
        } else {
          scanText(node.raw, multiFile ? node.path : undefined);
        }
      }

      return matchCount > 0 ? 0 : 1;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function createHeadTailCommand(mode: 'head' | 'tail'): CommandDefinition {
  return {
    name: mode,
    summary: mode === 'head' ? 'Output the first part of files' : 'Output the last part of files',
    usage: `${mode} [-n lines] [file]`,
    execute(ctx) {
      let count = 10;
      let filePath: string | null = null;

      for (let i = 0; i < ctx.args.length; i++) {
        const arg = ctx.args[i];
        if (arg === '-n' && ctx.args[i + 1]) {
          count = Math.max(0, Number.parseInt(ctx.args[++i], 10) || 10);
        } else if (/^-\d+$/.test(arg)) {
          count = Math.max(0, Number.parseInt(arg.slice(1), 10));
        } else if (!arg.startsWith('-')) {
          filePath = arg;
        }
      }

      let text: string;
      if (filePath) {
        const node = ctx.vfs.getNode(filePath);
        if (!node) {
          ctx.writeError(`${mode}: cannot open '${filePath}': No such file or directory`);
          return 1;
        }
        if (node.type === 'dir') {
          ctx.writeError(`${mode}: error reading '${filePath}': Is a directory`);
          return 1;
        }
        text = node.raw;
      } else if (ctx.stdin !== null) {
        text = ctx.stdin;
      } else {
        ctx.writeError(`${mode}: missing file or piped input`);
        return 1;
      }

      const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
      const slice = mode === 'head' ? lines.slice(0, count) : lines.slice(-count);
      ctx.writeln(slice.join('\n'));
      return 0;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function createWcCommand(): CommandDefinition {
  return {
    name: 'wc',
    summary: 'Print line, word, and byte counts',
    usage: 'wc [-l] [-w] [-c] [file]',
    execute(ctx) {
      let showL = false;
      let showW = false;
      let showC = false;
      let filePath: string | null = null;

      for (const arg of ctx.args) {
        if (arg.startsWith('-') && arg.length > 1) {
          for (const ch of arg.slice(1)) {
            if (ch === 'l') showL = true;
            else if (ch === 'w') showW = true;
            else if (ch === 'c') showC = true;
          }
        } else {
          filePath = arg;
        }
      }

      if (!showL && !showW && !showC) {
        showL = showW = showC = true;
      }

      let text: string;
      if (filePath) {
        const node = ctx.vfs.getNode(filePath);
        if (!node || node.type !== 'file') {
          ctx.writeError(`wc: ${filePath}: No such file`);
          return 1;
        }
        text = node.raw;
      } else if (ctx.stdin !== null) {
        text = ctx.stdin;
      } else {
        ctx.writeError('wc: missing file or piped input');
        return 1;
      }

      const lines = text ? text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0) : 0;
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      const bytes = new TextEncoder().encode(text).length;

      const parts: string[] = [];
      if (showL) parts.push(String(lines).padStart(6));
      if (showW) parts.push(String(words).padStart(6));
      if (showC) parts.push(String(bytes).padStart(6));
      if (filePath) parts.push(` ${filePath}`);
      ctx.writeln(parts.join(' '));
      return 0;
    },
    complete({ current, vfs }) {
      return vfs.completePath(current, false);
    },
  };
}

function createEchoCommand(): CommandDefinition {
  return {
    name: 'echo',
    summary: 'Display a line of text',
    usage: 'echo [-n] [text...]',
    execute(ctx) {
      let noNewline = false;
      const words = [...ctx.args];
      if (words[0] === '-n') {
        noNewline = true;
        words.shift();
      }
      const out = words.join(' ');
      if (noNewline) ctx.write(out);
      else ctx.writeln(out);
      return 0;
    },
  };
}

function createClearCommand(): CommandDefinition {
  return {
    name: 'clear',
    aliases: ['cls'],
    summary: 'Clear the terminal screen',
    usage: 'clear',
    execute(ctx) {
      ctx.clear();
      return 0;
    },
  };
}

function createHistoryCommand(): CommandDefinition {
  return {
    name: 'history',
    summary: 'Show or clear command history',
    usage: 'history [-c]',
    execute(ctx) {
      if (ctx.args[0] === '-c') {
        ctx.clearHistory();
        return 0;
      }
      const width = Math.max(4, String(ctx.history.length).length);
      ctx.history.forEach((cmd, idx) => {
        ctx.writeln(`${String(idx + 1).padStart(width)}  ${cmd}`);
      });
      return 0;
    },
  };
}

function createAutoCommand(): CommandDefinition {
  const subcommands = ['start', 'stop', 'on', 'off', 'status'];
  return {
    name: 'auto',
    summary: 'Start or configure auto-typing demo mode',
    usage: 'auto [start | stop | on | off | status]',
    execute(ctx) {
      const action = (ctx.args[0] ?? 'start').toLowerCase();
      switch (action) {
        case 'start': {
          ctx.writeln('Auto-typing demo started (move mouse or press any key to take control).', 'term-accent');
          ctx.startAutoPilot();
          return 0;
        }
        case 'stop':
        case 'off': {
          ctx.setAutoPilotIdleEnabled(false);
          ctx.writeln('Auto-typing disabled. Run "auto" or "auto on" to re-enable.', 'term-muted');
          return 0;
        }
        case 'on': {
          ctx.setAutoPilotIdleEnabled(true);
          ctx.writeln('Idle auto-typing enabled (~2.5s idle with mouse still).', 'term-accent');
          return 0;
        }
        case 'status': {
          const st = ctx.getAutoPilotStatus();
          ctx.writeln(
            `auto: ${st.running ? 'running' : 'idle'} (idle-trigger: ${st.idleEnabled ? 'on' : 'off'})`,
          );
          return 0;
        }
        default: {
          ctx.writeError(`auto: unknown subcommand '${action}'. Usage: auto [start | stop | on | off | status]`);
          return 1;
        }
      }
    },
    complete({ current }) {
      return subcommands.filter((s) => s.startsWith(current));
    },
  };
}

function createResetCommand(): CommandDefinition {
  return {
    name: 'reset',
    summary: 'Stop all live code blocks and restore default UI/window state',
    usage: 'reset',
    execute(ctx) {
      const stopped = ctx.resetLiveEffects();
      ctx.writeln(
        stopped > 0
          ? `Stopped ${stopped} live code block${stopped === 1 ? '' : 's'} and restored UI.`
          : 'UI state restored.',
        'term-accent',
      );
      return 0;
    },
  };
}

function createThemeCommand(): CommandDefinition {
  return {
    name: 'theme',
    summary: 'Switch terminal color theme',
    usage: 'theme [list | <name>]',
    execute(ctx) {
      const themes = ctx.listThemes();
      const current = ctx.getTheme();
      const target = ctx.args[0];

      if (!target || target === 'list') {
        themes.forEach((t) => {
          const marker = t === current ? '* ' : '  ';
          ctx.writeln(`${marker}${t}`, t === current ? 'term-accent' : undefined);
        });
        return 0;
      }

      if (!ctx.setTheme(target)) {
        ctx.writeError(`theme: unknown theme '${target}'. Available: ${themes.join(', ')}`);
        return 1;
      }
      ctx.writeln(`Theme switched to ${target}`, 'term-accent');
      return 0;
    },
    complete({ current, themes }) {
      return ['list', ...themes].filter((t) => t.startsWith(current));
    },
  };
}

function createHelpCommand(): CommandDefinition {
  return {
    name: 'help',
    aliases: ['?'],
    summary: 'Show available commands and shortcuts',
    usage: 'help [command]',
    execute(ctx) {
      const target = ctx.args[0];
      if (target) {
        const cmd = ctx.getCommand(target);
        if (!cmd) {
          ctx.writeError(`help: no help topics match '${target}'`);
          return 1;
        }
        ctx.writeln(`${cmd.name} - ${cmd.summary}`, 'term-accent');
        ctx.writeln(`Usage: ${cmd.usage}`);
        if (cmd.aliases?.length) {
          ctx.writeln(`Aliases: ${cmd.aliases.join(', ')}`);
        }
        return 0;
      }

      const cmds = ctx.getCommands();
      const maxName = Math.max(...cmds.map((c) => c.name.length));
      const rows = cmds
        .map(
          (c) =>
            `<div><span class="term-accent">${escapeHtml(c.name.padEnd(maxName + 2))}</span><span class="term-muted">${escapeHtml(c.summary)}</span></div>`,
        )
        .join('');

      const shortcuts = [
        ['Tab / Tab×2', 'Autocomplete commands & paths'],
        ['↑ / ↓', 'Browse command history'],
        ['Ctrl+R', 'Reverse search command history'],
        ['Ctrl+L', 'Clear screen'],
        ['Ctrl+C', 'Cancel current input'],
        ['Ctrl+A / E', 'Jump to start / end of line'],
        ['Ctrl+U / K / W', 'Kill to start / end / previous word'],
      ]
        .map(
          ([k, desc]) =>
            `<div><span class="term-accent">${escapeHtml(k.padEnd(16))}</span><span class="term-muted">${escapeHtml(desc)}</span></div>`,
        )
        .join('');

      ctx.writeHtml(
        [
          '<div class="help-section"><div class="help-title">Built-in Commands</div>',
          rows,
          '</div>',
          '<div class="help-section"><div class="help-title">Keyboard Shortcuts</div>',
          shortcuts,
          '</div>',
          '<div class="term-muted">Tip: supports pipes (|), chains (&amp;&amp;, ||, ;), and clicking links inside rendered Markdown.</div>',
        ].join(''),
      );
      return 0;
    },
    complete({ current, commands }) {
      return commands.filter((c) => c.startsWith(current));
    },
  };
}

function createMetaCommands(): CommandDefinition[] {
  return [
    {
      name: 'whoami',
      summary: 'Print effective user name',
      usage: 'whoami',
      execute(ctx) {
        ctx.writeln(ctx.config.user);
        return 0;
      },
    },
    {
      name: 'hostname',
      summary: 'Show system host name',
      usage: 'hostname',
      execute(ctx) {
        ctx.writeln(ctx.config.host);
        return 0;
      },
    },
    {
      name: 'uname',
      summary: 'Print system information',
      usage: 'uname [-a]',
      execute(ctx) {
        if (ctx.args.includes('-a')) {
          ctx.writeln(`HTMLTerminal ${ctx.config.host} 1.0.0-singlefile ${ctx.buildTime} wasm-free VanillaTS/Browser`);
        } else {
          ctx.writeln('HTMLTerminal');
        }
        return 0;
      },
    },
    {
      name: 'date',
      summary: 'Print the current date and time',
      usage: 'date',
      execute(ctx) {
        ctx.writeln(new Date().toString());
        return 0;
      },
    },
    {
      name: 'env',
      summary: 'Print environment variables',
      usage: 'env',
      execute(ctx) {
        for (const [k, v] of Object.entries(ctx.env)) {
          ctx.writeln(`${k}=${v}`);
        }
        return 0;
      },
    },
    {
      name: 'which',
      summary: 'Locate a builtin command',
      usage: 'which <command>',
      execute(ctx) {
        const name = ctx.args[0];
        if (!name) return 1;
        const cmd = ctx.getCommand(name);
        if (!cmd) {
          ctx.writeError(`${name} not found`);
          return 1;
        }
        ctx.writeln(`${cmd.name}: shell built-in command`);
        return 0;
      },
      complete({ current, commands }) {
        return commands.filter((c) => c.startsWith(current));
      },
    },
  ];
}

export function createBuiltinCommands(): CommandDefinition[] {
  return [
    createLsCommand(),
    createCdCommand(),
    createPwdCommand(),
    createCatCommand(),
    createOpenCommand(),
    createTreeCommand(),
    createFindCommand(),
    createGrepCommand(),
    createHeadTailCommand('head'),
    createHeadTailCommand('tail'),
    createWcCommand(),
    createEchoCommand(),
    createClearCommand(),
    createHistoryCommand(),
    createAutoCommand(),
    createResetCommand(),
    createThemeCommand(),
    createHelpCommand(),
    ...createMetaCommands(),
  ];
}
