import fs from 'node:fs';
import path from 'node:path';
import { transformWithEsbuild, type Plugin } from 'vite';
import { Marked } from 'marked';
import hljs from 'highlight.js';

export interface VfsPluginOptions {
  /** Directory relative to project root that maps to ~ */
  rootDir?: string;
}

export interface AsciiMetaConfig {
  text?: string;
  piece?: string;
  font?: string;
  shadow?: string;
  effect?: 'type' | 'glint' | 'still';
  speed?: number;
  color?: string | string[];
  shadowColor?: string;
  fps?: number;
  delay?: number;
  maxWidth?: number;
}

export interface VfsFileMeta {
  title?: string;
  description?: string;
  ascii?: AsciiMetaConfig;
  [key: string]: unknown;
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
  meta?: VfsFileMeta;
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
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
};

const IMAGE_EXTS = new Set(Object.keys(MIME_BY_EXT));
const RUNNABLE_LANGS = new Set(['js', 'javascript', 'ts', 'typescript']);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toBase64(str: string): string {
  return Buffer.from(str, 'utf-8').toString('base64');
}

function isExternalHref(href: string): boolean {
  return /^(https?:|mailto:|tel:|#|javascript:|data:)/i.test(href);
}

function isInsideDir(targetPath: string, rootDir: string): boolean {
  const rel = path.relative(rootDir, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function inlineLocalImage(href: string, mdFileDir: string, rootAbsDir: string): string {
  if (!href || isExternalHref(href)) return href;
  const cleanHref = href.split(/[?#]/)[0].trim().replace(/\\/g, '/');
  if (!cleanHref) return href;

  let decoded: string;
  try {
    decoded = decodeURIComponent(cleanHref);
  } catch {
    decoded = cleanHref;
  }

  let resolved: string;
  if (decoded.startsWith('~/')) {
    resolved = path.resolve(rootAbsDir, decoded.slice(2));
  } else if (decoded.startsWith('/')) {
    resolved = path.resolve(rootAbsDir, decoded.slice(1));
  } else {
    resolved = path.resolve(mdFileDir, decoded);
  }

  if (!isInsideDir(resolved, rootAbsDir) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return href;
  }
  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) return href;
  const base64 = fs.readFileSync(resolved).toString('base64');
  return `data:${mime};base64,${base64}`;
}

interface PendingCodeBlock {
  placeholder: string;
  text: string;
  lang: string;
  isLive: boolean;
  isRunnable: boolean;
  isCollapsed: boolean;
}

async function renderCodeBlockHtml(block: PendingCodeBlock): Promise<string> {
  const { text, lang, isRunnable, isCollapsed } = block;
  const displayLang = lang || 'text';
  const lineCount = text.length === 0 ? 0 : text.replace(/\r?\n$/, '').split(/\r?\n/).length;
  const collapsedCls = isCollapsed ? ' is-collapsed' : '';
  const expandedAttr = isCollapsed ? 'false' : 'true';

  let highlighted: string;
  if (lang && lang !== 'text' && lang !== 'plain' && hljs.getLanguage(lang)) {
    highlighted = hljs.highlight(text, { language: lang }).value;
  } else if (!lang) {
    highlighted = escapeHtml(text);
  } else {
    highlighted = hljs.highlightAuto(text).value;
  }

  const rawB64 = toBase64(text);

  if (!isRunnable) {
    return [
      `<div class="md-code-block is-static${collapsedCls}" data-raw-b64="${rawB64}">`,
      `  <div class="md-code-bar" role="button" tabindex="0" aria-expanded="${expandedAttr}" title="Click to expand/collapse code">`,
      `    <span class="md-code-meta"><span class="md-code-chevron" aria-hidden="true">&#9656;</span><span class="md-code-lang">${escapeHtml(displayLang)}</span><span class="md-code-lines">${lineCount}L</span></span>`,
      '    <span class="md-code-actions">',
      '      <button class="md-code-btn md-copy-btn" type="button" data-action="copy">copy</button>',
      '    </span>',
      '  </div>',
      `  <pre class="md-pre"><code class="hljs language-${escapeHtml(displayLang)}">${highlighted}</code></pre>`,
      '</div>',
    ].join('\n');
  }

  let compiledJs = text;
  let compileError = '';
  const isTs = lang === 'ts' || lang === 'typescript';

  if (isTs) {
    try {
      const result = await transformWithEsbuild(text, 'markdown-block.ts', {
        loader: 'ts',
        target: 'es2022',
      });
      compiledJs = result.code;
    } catch (err) {
      compileError = err instanceof Error ? err.message : String(err);
    }
  }

  const compiledB64 = toBase64(compiledJs);
  const errorAttr = compileError ? ` data-compile-error="${escapeHtml(compileError)}"` : '';
  const runnableKind = isTs ? 'ts' : 'js';

  return [
    `<div class="md-code-block is-runnable${collapsedCls}" data-runnable="${runnableKind}" data-raw-b64="${rawB64}" data-compiled-b64="${compiledB64}"${errorAttr}>`,
    '  <div class="md-run-mount" hidden></div>',
    '  <div class="md-run-output" hidden></div>',
    `  <div class="md-code-bar" role="button" tabindex="0" aria-expanded="${expandedAttr}" title="Click to view source">`,
    `    <span class="md-code-meta"><span class="md-code-chevron" aria-hidden="true">&#9656;</span><span class="md-code-lang">${escapeHtml(displayLang)}</span><span class="md-code-lines">${lineCount}L</span></span>`,
    '    <span class="md-code-actions">',
    '      <button class="md-code-btn md-edit-btn" type="button" data-action="edit" title="Edit code (Ctrl+Enter to apply)">edit</button>',
    '      <button class="md-code-btn md-copy-btn" type="button" data-action="copy">copy</button>',
    '    </span>',
    '  </div>',
    `  <pre class="md-pre"><code class="hljs language-${escapeHtml(displayLang)}">${highlighted}</code></pre>`,
    '</div>',
  ].join('\n');
}

async function compileMarkdown(
  raw: string,
  mdAbsPath: string,
  rootAbsDir: string,
  vfsDirPath: string,
): Promise<string> {
  const mdFileDir = path.dirname(mdAbsPath);
  const pendingBlocks: PendingCodeBlock[] = [];
  let blockSeq = 0;

  const marked = new Marked({
    gfm: true,
    breaks: false,
  });

  marked.use({
    renderer: {
      code({ text, lang }) {
        const tokens = (lang || '')
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
        const primaryLang = tokens[0] || '';
        const flags = new Set(tokens.slice(1));
        const isRunnable = RUNNABLE_LANGS.has(primaryLang) && !flags.has('static') && !flags.has('norun');
        const isLive = isRunnable && (flags.has('live') || flags.has('auto'));
        const isCollapsed = !flags.has('open') && !flags.has('expanded');
        const placeholder = `<!--__VFS_CODE_BLOCK_${blockSeq++}__-->`;

        pendingBlocks.push({
          placeholder,
          text,
          lang: primaryLang,
          isLive,
          isRunnable,
          isCollapsed,
        });

        return placeholder;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        if (!href || isExternalHref(href)) {
          const targetAttr = href && /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
          return `<a href="${escapeHtml(href || '#')}"${titleAttr}${targetAttr}>${text}</a>`;
        }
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
      html({ text }) {
        return text.replace(
          /(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi,
          (_m, prefix: string, quote: string, src: string) => {
            const resolvedSrc = inlineLocalImage(src, mdFileDir, rootAbsDir);
            return `${prefix}${quote}${escapeHtml(resolvedSrc)}${quote}`;
          },
        );
      },
    },
  });

  let html = marked.parse(raw) as string;

  if (pendingBlocks.length > 0) {
    const rendered = await Promise.all(pendingBlocks.map((b) => renderCodeBlockHtml(b)));
    pendingBlocks.forEach((block, i) => {
      html = html.replace(block.placeholder, () => rendered[i]);
    });
  }

  return html;
}

function parseYamlScalar(rawValue: string): unknown {
  const v = rawValue.trim();
  if (!v) return '';
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((item) => {
        const cleaned = item.trim();
        if (
          (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
          (cleaned.startsWith("'") && cleaned.endsWith("'"))
        ) {
          return cleaned.slice(1, -1);
        }
        return cleaned;
      })
      .filter(Boolean);
  }
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

function parseFrontmatter(raw: string): { meta?: VfsFileMeta; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return { body: raw };
  }

  const yamlBlock = match[1];
  const body = raw.slice(match[0].length);
  const flat: Record<string, unknown> = {};
  let currentNestedKey: string | null = null;

  for (const line of yamlBlock.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;

    // Nested property under a parent key (e.g., `  font: slim`)
    const nestedMatch = line.match(/^[ \t]+([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (nestedMatch && currentNestedKey) {
      const parent = flat[currentNestedKey];
      if (parent && typeof parent === 'object' && !Array.isArray(parent)) {
        (parent as Record<string, unknown>)[nestedMatch[1]] = parseYamlScalar(nestedMatch[2]);
      }
      continue;
    }

    const topMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!topMatch) continue;

    const key = topMatch[1];
    const valuePart = topMatch[2].trim();
    if (!valuePart) {
      flat[key] = {};
      currentNestedKey = key;
    } else {
      flat[key] = parseYamlScalar(valuePart);
      currentNestedKey = null;
    }
  }

  // Normalize ascii config from either nested `ascii: { ... }` or shorthand `ascii: "TEXT"` + `asciiFont`, etc.
  const meta: VfsFileMeta = { ...flat };
  let asciiCfg: AsciiMetaConfig | undefined;

  if (typeof flat.ascii === 'string' && flat.ascii.trim()) {
    asciiCfg = { text: flat.ascii.trim() };
  } else if (flat.ascii && typeof flat.ascii === 'object' && !Array.isArray(flat.ascii)) {
    asciiCfg = { ...(flat.ascii as AsciiMetaConfig) };
  }

  const shorthandKeys: Array<[string, keyof AsciiMetaConfig]> = [
    ['asciiText', 'text'],
    ['asciiPiece', 'piece'],
    ['asciiFont', 'font'],
    ['asciiShadow', 'shadow'],
    ['asciiEffect', 'effect'],
    ['asciiSpeed', 'speed'],
    ['asciiColor', 'color'],
    ['asciiShadowColor', 'shadowColor'],
    ['asciiFps', 'fps'],
    ['asciiDelay', 'delay'],
    ['asciiMaxWidth', 'maxWidth'],
  ];

  for (const [srcKey, targetKey] of shorthandKeys) {
    if (flat[srcKey] !== undefined) {
      asciiCfg = asciiCfg ?? {};
      (asciiCfg as Record<string, unknown>)[targetKey] = flat[srcKey];
    }
  }

  if (asciiCfg && (asciiCfg.text || asciiCfg.piece)) {
    meta.ascii = asciiCfg;
  } else {
    delete meta.ascii;
  }

  return {
    meta: Object.keys(meta).length > 0 ? meta : undefined,
    body,
  };
}

function classifyKind(fileName: string): 'markdown' | 'html' | 'text' | 'asset' {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.md' || ext === '.markdown') return 'markdown';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (IMAGE_EXTS.has(ext)) return 'asset';
  return 'text';
}

async function scanDirectory(absDir: string, rootAbsDir: string, vfsPath: string): Promise<SerializedVfsDir> {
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
      dirNode.children[entry.name] = await scanDirectory(childAbs, rootAbsDir, childVfs);
      continue;
    }

    if (!entry.isFile()) continue;

    const kind = classifyKind(entry.name);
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
      const { meta, body } = parseFrontmatter(raw);
      if (meta) {
        fileNode.meta = meta;
      }
      fileNode.html = await compileMarkdown(body, childAbs, rootAbsDir, vfsPath);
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
    async load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      const tree = await scanDirectory(mdsAbsPath, mdsAbsPath, '~');
      const buildTime = new Date().toISOString();
      return [
        `export const vfsRoot = ${JSON.stringify(tree)};`,
        `export const buildTime = ${JSON.stringify(buildTime)};`,
      ].join('\n');
    },
    configureServer(server) {
      server.watcher.add(mdsAbsPath);

      const handleFsChange = async (changedPath: string) => {
        const normalizedChanged = path.resolve(changedPath);
        if (!normalizedChanged.startsWith(mdsAbsPath)) return;

        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
        if (mod) {
          server.moduleGraph.invalidateModule(mod);
        }

        const rel = path.relative(mdsAbsPath, normalizedChanged).split(path.sep).join('/');
        const changedVfsPath = rel ? `~/${rel}` : '~';

        try {
          const tree = await scanDirectory(mdsAbsPath, mdsAbsPath, '~');
          server.ws.send({
            type: 'custom',
            event: 'vfs:update',
            data: {
              tree,
              changedPath: changedVfsPath,
              buildTime: new Date().toISOString(),
            },
          });
        } catch (err) {
          server.config.logger.error(`[vfs-plugin] Failed to hot-update ${changedVfsPath}: ${String(err)}`);
        }
      };

      server.watcher.on('add', (p) => void handleFsChange(p));
      server.watcher.on('change', (p) => void handleFsChange(p));
      server.watcher.on('unlink', (p) => void handleFsChange(p));
      server.watcher.on('addDir', (p) => void handleFsChange(p));
      server.watcher.on('unlinkDir', (p) => void handleFsChange(p));
    },
  };
}
