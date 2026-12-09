/// <reference types="vite/client" />

declare module 'virtual:vfs' {
  import type { VfsDir } from './engine/types';
  export const vfsRoot: VfsDir;
  export const buildTime: string;
}
