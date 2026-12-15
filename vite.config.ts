import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { vfsPlugin } from './plugins/vfs-plugin';

export default defineConfig({
  plugins: [
    vfsPlugin({ rootDir: 'mds' }),
    viteSingleFile({
      removeViteModuleLoader: true,
    }),
  ],
  build: {
    target: 'es2022',
    minify: 'esbuild',
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
    outDir:'docs'
  },
});
