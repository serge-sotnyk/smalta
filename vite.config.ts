import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { pwa } from './tools/pwa/plugin.ts';

// The site is served from https://<user>.github.io/smalta/, so every URL is
// prefixed with /smalta/. TVs have an old WebView: the output is lowered to
// Chrome 90, and tsconfig's `lib` keeps newer built-ins out of the source.
export default defineConfig({
  base: '/smalta/',
  plugins: [pwa()],
  input: {
    main: resolve(import.meta.dirname, 'index.html'),
    skins: resolve(import.meta.dirname, 'skins.html'),
  },
  build: { target: 'chrome90' },
  test: { include: ['src/**/*.test.ts', 'tools/**/*.test.ts'] },
});
