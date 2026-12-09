import type { VfsApi, VfsDir, VfsNode } from './types';

export class VirtualFileSystem implements VfsApi {
  private _root: VfsDir;
  private _cwd = '~';
  private _prevCwd = '~';

  constructor(root: VfsDir) {
    this._root = root;
  }

  get root(): VfsDir {
    return this._root;
  }

  replaceRoot(nextRoot: VfsDir): void {
    this._root = nextRoot;
    if (!this.getNode(this._cwd)) {
      this._cwd = '~';
    }
    if (!this.getNode(this._prevCwd)) {
      this._prevCwd = '~';
    }
  }

  get cwd(): string {
    return this._cwd;
  }

  get prevCwd(): string {
    return this._prevCwd;
  }

  resolvePath(input: string, base: string = this._cwd): string {
    const trimmed = input.trim();
    if (!trimmed || trimmed === '~' || trimmed === '/') {
      return '~';
    }

    let rawPath: string;
    if (trimmed.startsWith('~/')) {
      rawPath = trimmed.slice(2);
    } else if (trimmed.startsWith('/')) {
      rawPath = trimmed.slice(1);
    } else {
      const baseRel = base === '~' ? '' : base.slice(2);
      rawPath = baseRel ? `${baseRel}/${trimmed}` : trimmed;
    }

    const parts = rawPath.split('/').filter((seg) => seg.length > 0 && seg !== '.');
    const stack: string[] = [];

    for (const part of parts) {
      if (part === '..') {
        stack.pop();
      } else {
        stack.push(part);
      }
    }

    return stack.length === 0 ? '~' : `~/${stack.join('/')}`;
  }

  getNode(targetPath: string): VfsNode | null {
    const normalized = this.resolvePath(targetPath);
    if (normalized === '~') {
      return this.root;
    }

    const segments = normalized.slice(2).split('/');
    let current: VfsNode = this.root;

    for (const seg of segments) {
      if (current.type !== 'dir') {
        return null;
      }
      const next: VfsNode | undefined = current.children[seg];
      if (!next) {
        return null;
      }
      current = next;
    }

    return current;
  }

  setCwd(nextPath: string): { ok: true; cwd: string } | { ok: false; error: string } {
    const target = nextPath === '-' ? this._prevCwd : nextPath;
    const resolved = this.resolvePath(target);
    const node = this.getNode(resolved);

    if (!node) {
      return { ok: false, error: `cd: ${nextPath}: No such file or directory` };
    }
    if (node.type !== 'dir') {
      return { ok: false, error: `cd: ${nextPath}: Not a directory` };
    }

    this._prevCwd = this._cwd;
    this._cwd = resolved;
    return { ok: true, cwd: this._cwd };
  }

  listDir(dirPath: string, includeHidden = false): VfsNode[] | null {
    const node = this.getNode(dirPath);
    if (!node || node.type !== 'dir') {
      return null;
    }
    return Object.values(node.children)
      .filter((child) => includeHidden || !child.name.startsWith('.'))
      .sort((a, b) => {
        if (a.type !== b.type) {
          return a.type === 'dir' ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }

  completePath(partial: string, dirsOnly = false): string[] {
    const lastSlash = partial.lastIndexOf('/');
    let dirPrefix: string;
    let searchDirPath: string;
    let namePrefix: string;

    if (lastSlash === -1) {
      dirPrefix = '';
      searchDirPath = this._cwd;
      namePrefix = partial;
    } else {
      dirPrefix = partial.slice(0, lastSlash + 1);
      const rawDir = partial.slice(0, lastSlash) || '/';
      searchDirPath = this.resolvePath(rawDir);
      namePrefix = partial.slice(lastSlash + 1);
    }

    const includeHidden = namePrefix.startsWith('.');
    const entries = this.listDir(searchDirPath, includeHidden);
    if (!entries) return [];

    return entries
      .filter((entry) => {
        if (dirsOnly && entry.type !== 'dir') return false;
        return entry.name.startsWith(namePrefix);
      })
      .map((entry) => {
        const suffix = entry.type === 'dir' ? '/' : '';
        return `${dirPrefix}${entry.name}${suffix}`;
      });
  }

  walk(dir: VfsDir, visitor: (node: VfsNode, depth: number) => void, depth = 0): void {
    const children = Object.values(dir.children).sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    for (const child of children) {
      visitor(child, depth);
      if (child.type === 'dir') {
        this.walk(child, visitor, depth + 1);
      }
    }
  }
}
