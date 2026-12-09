import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { Marked } from 'marked';
import hljs from 'highlight.js';

export interface VfsPluginOptions {
  /** Directory relative to project root that maps to ~ */
  rootDir?: string;
}

export interface SerializedVfsFile {
  type: 'file';
  kind: 'markdown' | 'html' | 'text';
  name: string;
  path: string;
  size: number;
  mtime: string;
  raw: string;
  html?: string;
}

export interface SerializedVfsDir {
  type: 'dir';
  name: string;
  path: string;
  mtime: string;
  children: Record<string, SerializedVfsNode>;
}

export type SerializedVfsNode = SerializedVfsFile | SerializedVfsDir;

const VIRTUAL_MODULE_ID = 'virtual:vfs';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_MODULE_ID;

const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const IMAGE_EXTS = new Set(Object.keys(MIME_BY_EXT));

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isExternalHref(href: string): boolean {
  return /^(https?:|mailto:|tel:|#|javascript:|data:)/i.test(href);
}

function inlineLocalImage(href: string, mdFileDir: string, rootAbsDir: string): string {
  if (!href || isExternalHref(href)) return href;
  const cleanHref = href.split(/[?#]/)[0];
  const resolved = path.resolve(mdFileDir, decodeURIComponent(cleanHref));
  // Keep image resolution strictly inside the mds root directory
  if (!resolved.startsWith(rootAbsDir) || !fs.existsSync(resolved)) {
    return href;
  }
  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) return href;
  const base64 = fs.readFileSync(resolved).toString('base64');
  return `data:${mime};base64,${base64}`;
}

function compileMarkdown(raw: string, mdAbsPath: string, rootAbsDir: string, vfsDirPath: string): string {
  const mdFileDir = path.dirname(mdAbsPath);
  const marked = new Marked({
    gfm: true,
    breaks: false,
  });

  marked.use({
    renderer: {
      code({ text, lang }) {
        const cleanLang = (lang || '').trim().split(/\s+/)[0].toLowerCase();
        let highlighted: string;
        let displayLang = cleanLang || 'text';

        if (cleanLang && cleanLang !== 'text' && cleanLang !== 'plain' && hljs.getLanguage(cleanLang)) {
          highlighted = hljs.highlight(text, { language: cleanLang }).value;
        } else if (!cleanLang) {
          highlighted = escapeHtml(text);
        } else {
          highlighted = hljs.highlightAuto(text).value;
        }

        const encodedRaw = escapeHtml(text);
        return [
          '<div class="md-code-block">',
          '  <div class="md-code-header">',
          `    <span class="md-code-lang">${escapeHtml(displayLang)}</span>`,
          `    <button class="md-copy-btn" type="button" data-copy="${encodedRaw}">copy</button>`,
          '  </div>',
          `  <pre class="md-pre"><code class="hljs language-${escapeHtml(displayLang)}">${highlighted}</code></pre>`,
          '</div>',
        ].join('\n');
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        if (!href || isExternalHref(href)) {
          const targetAttr = href && /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
          return `<a href="${escapeHtml(href || '#')}"${titleAttr}${targetAttr}>${text}</a>`;
        }
        // Resolve relative VFS link against current markdown file's virtual directory
        const normalizedTarget = path.posix.normalize(
          href.startsWith('~/')
            ? href
            : href.startsWith('/')
              ? `~${href}`
              : path.posix.join(vfsDirPath, href),
        );
        return `<a href="#vfs:${escapeHtml(normalizedTarget)}" class="md-vfs-link" data-vfs-href="${escapeHtml(normalizedTarget)}"${titleAttr}>${text}</a>`;
      },
      image({ href, title, text }) {
        const resolvedSrc = inlineLocalImage(href || '', mdFileDir, rootAbsDir);
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<img src="${escapeHtml(resolvedSrc)}" alt="${escapeHtml(text || '')}"${titleAttr} loading="lazy" />`;
      },
    },
  });

  return marked.parse(raw) as string;
}

function classifyKind(fileName: string): 'markdown' | 'html' | 'text' | 'asset' {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.md' || ext === '.markdown') return 'markdown';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (IMAGE_EXTS.has(ext)) return 'asset';
  return 'text';
}

function scanDirectory(absDir: string, rootAbsDir: string, vfsPath: string): SerializedVfsDir {
  const stat = fs.existsSync(absDir) ? fs.statSync(absDir) : null;
  const dirNode: SerializedVfsDir = {
    type: 'dir',
    name: vfsPath === '~' ? '~' : path.basename(absDir),
    path: vfsPath,
    mtime: (stat ? stat.mtime : new Date()).toISOString(),
    children: {},
  };

  if (!fs.existsSync(absDir)) {
    return dirNode;
  }

  const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue;

    const childAbs = path.join(absDir, entry.name);
    const childVfs = `${vfsPath}/${entry.name}`;

    if (entry.isDirectory()) {
      dirNode.children[entry.name] = scanDirectory(childAbs, rootAbsDir, childVfs);
      continue;
    }

    if (!entry.isFile()) continue;

    const kind = classifyKind(entry.name);
    // Standalone image assets are inlined into markdown when referenced; skip listing raw binary images in VFS
    if (kind === 'asset') continue;

    const fileStat = fs.statSync(childAbs);
    const raw = fs.readFileSync(childAbs, 'utf-8');

    const fileNode: SerializedVfsFile = {
      type: 'file',
      kind,
      name: entry.name,
      path: childVfs,
      size: fileStat.size,
      mtime: fileStat.mtime.toISOString(),
      raw,
    };

    if (kind === 'markdown') {
      fileNode.html = compileMarkdown(raw, childAbs, rootAbsDir, vfsPath);
    }

    dirNode.children[entry.name] = fileNode;
  }

  return dirNode;
}

export function vfsPlugin(options: VfsPluginOptions = {}): Plugin {
  const rootDirName = options.rootDir ?? 'mds';
  let projectRoot = process.cwd();
  let mdsAbsPath = path.resolve(projectRoot, rootDirName);

  return {
    name: 'vite-plugin-htmlterminal-vfs',
    configResolved(config) {
      projectRoot = config.root;
      mdsAbsPath = path.resolve(projectRoot, rootDirName);
    },
    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      const tree = scanDirectory(mdsAbsPath, mdsAbsPath, '~');
      const buildTime = new Date().toISOString();
      return [
        `export const vfsRoot = ${JSON.stringify(tree)};`,
        `export const buildTime = ${JSON.stringify(buildTime)};`,
      ].join('\n');
    },
    configureServer(server) {
      server.watcher.add(mdsAbsPath);
      const handleFsChange = (changedPath: string) => {
        const normalizedChanged = path.resolve(changedPath);
        if (!normalizedChanged.startsWith(mdsAbsPath)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
        if (mod) {
          server.moduleGraph.invalidateModule(mod);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', handleFsChange);
      server.watcher.on('change', handleFsChange);
      server.watcher.on('unlink', handleFsChange);
      server.watcher.on('addDir', handleFsChange);
      server.watcher.on('unlinkDir', handleFsChange);
    },
  };
}
