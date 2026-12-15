export type VfsFileKind = 'markdown' | 'html' | 'text';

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

export interface VfsFile {
  type: 'file';
  kind: VfsFileKind;
  name: string;
  path: string;
  size: number;
  mtime: string;
  raw: string;
  html?: string;
  meta?: VfsFileMeta;
}

export interface VfsDir {
  type: 'dir';
  name: string;
  path: string;
  mtime: string;
  children: Record<string, VfsNode>;
}

export type VfsNode = VfsFile | VfsDir;

export interface TerminalConfig {
  user: string;
  host: string;
  defaultTheme: string;
  startupFile?: string;
}

export interface AutoPilotStatus {
  running: boolean;
  idleEnabled: boolean;
}

export interface CommandContext {
  args: string[];
  rawCommand: string;
  stdin: string | null;
  isPipedOut: boolean;
  vfs: VfsApi;
  config: TerminalConfig;
  env: Record<string, string>;
  history: string[];
  lastExitCode: number;
  buildTime: string;
  write: (text: string, className?: string) => void;
  writeln: (text?: string, className?: string) => void;
  writeHtml: (html: string, className?: string) => void;
  writeMarkdown: (html: string, sourcePath: string, meta?: VfsFileMeta) => Promise<void> | void;
  writeError: (text: string) => void;
  clear: () => void;
  clearHistory: () => void;
  openHtml: (file: VfsFile) => void;
  closeHtml: () => void;
  getAutoPilotStatus: () => AutoPilotStatus;
  startAutoPilot: () => void;
  stopAutoPilot: () => void;
  setAutoPilotIdleEnabled: (enabled: boolean) => void;
  resetLiveEffects: () => number;
  getTheme: () => string;
  setTheme: (theme: string) => boolean;
  listThemes: () => string[];
  getCommands: () => CommandDefinition[];
  getCommand: (name: string) => CommandDefinition | undefined;
}

export interface CommandDefinition {
  name: string;
  aliases?: string[];
  summary: string;
  usage: string;
  execute: (ctx: CommandContext) => number | Promise<number>;
  complete?: (ctx: {
    args: string[];
    current: string;
    vfs: VfsApi;
    themes: string[];
    commands: string[];
  }) => string[];
}

export interface VfsApi {
  readonly root: VfsDir;
  readonly cwd: string;
  readonly prevCwd: string;
  resolvePath: (input: string, base?: string) => string;
  getNode: (targetPath: string) => VfsNode | null;
  setCwd: (nextPath: string) => { ok: true; cwd: string } | { ok: false; error: string };
  listDir: (dirPath: string, includeHidden?: boolean) => VfsNode[] | null;
  completePath: (partial: string, dirsOnly?: boolean) => string[];
  walk: (dir: VfsDir, visitor: (node: VfsNode, depth: number) => void, depth?: number) => void;
}
