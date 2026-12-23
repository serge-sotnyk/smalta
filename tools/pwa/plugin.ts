// Vite plugin that makes the game an installable app (PWA): the web app
// manifest, the icon links, and a service worker that caches the whole built
// site for offline play (tools/pwa/sw.js).

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { HtmlTagDescriptor, Plugin } from 'vite';

const MANIFEST_FILE = 'manifest.webmanifest';
const SW_FILE = 'sw.js';
/** Drawn by tools/icons/ and committed in public/. */
const ICON_DIR = 'icons';
const GROUND = '#0b1113';

/** The web app manifest; its URLs are relative to the manifest, which lies at the site's base. */
export function webManifest(base: string): object {
  return {
    id: base,
    name: 'Smalta',
    short_name: 'Smalta',
    description: 'A five-minute duel for a mosaic of coloured glass.',
    categories: ['games'],
    start_url: base,
    scope: base,
    // The game plays both upright and on its side, so the orientation is left to the device.
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    background_color: GROUND,
    theme_color: GROUND,
    icons: [
      { src: `${ICON_DIR}/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${ICON_DIR}/icon-512.png`, sizes: '512x512', type: 'image/png' },
      { src: `${ICON_DIR}/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

/** Every file under `dir` (relative, with forward slashes, sorted). */
function listFiles(dir: string): string[] {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return walk(dir).map((path) => relative(dir, path).split(sep).join('/')).sort();
}

/** The service worker of a build: its files, the base address itself, and a version made of their contents. */
export function serviceWorker(template: string, files: readonly { path: string; bytes: Uint8Array }[]): string {
  const hash = createHash('sha256');
  for (const f of files) hash.update(f.path).update('\0').update(f.bytes);
  const version = hash.digest('hex').slice(0, 12);
  const urls = ['./', ...files.map((f) => f.path)];
  return template.replace("'__VERSION__'", JSON.stringify(version)).replace('__FILES__', JSON.stringify(urls, null, 2));
}

export function pwa(): Plugin {
  let base = '/';
  let outDir = 'dist';
  return {
    name: 'smalta-pwa',
    configResolved(config) {
      base = config.base;
      outDir = resolve(config.root, config.build.outDir);
    },
    // The dev server has no service worker, but it serves the manifest, so the page loads without errors.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0];
        if (path !== `${base}${MANIFEST_FILE}` && path !== `/${MANIFEST_FILE}`) return next();
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(JSON.stringify(webManifest(base)));
      });
    },
    transformIndexHtml(_html, ctx) {
      const link = (attrs: Record<string, string>): HtmlTagDescriptor => ({ tag: 'link', attrs, injectTo: 'head' });
      const meta = (name: string, content: string): HtmlTagDescriptor => ({ tag: 'meta', attrs: { name, content }, injectTo: 'head' });
      const tags = [link({ rel: 'icon', type: 'image/png', href: `${base}${ICON_DIR}/icon-64.png` })];
      if (ctx.filename.endsWith('index.html')) {
        tags.push(
          link({ rel: 'manifest', href: `${base}${MANIFEST_FILE}` }),
          link({ rel: 'apple-touch-icon', href: `${base}${ICON_DIR}/icon-180.png` }),
          // On an iPhone's home screen: no browser bars, the wall goes under the status bar (safe areas keep the rest clear).
          meta('apple-mobile-web-app-capable', 'yes'),
          meta('mobile-web-app-capable', 'yes'),
          meta('apple-mobile-web-app-status-bar-style', 'black-translucent'),
        );
      }
      return tags;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: MANIFEST_FILE, source: JSON.stringify(webManifest(base), null, 2) });
    },
    // Last: the files of public/ are in the output by now, so the list is complete.
    closeBundle() {
      const files = listFiles(outDir)
        .filter((path) => path !== SW_FILE)
        .map((path) => ({ path, bytes: readFileSync(join(outDir, path)) }));
      if (files.length === 0) return; // the build failed before writing
      const template = readFileSync(resolve(import.meta.dirname, 'sw.js'), 'utf8');
      writeFileSync(join(outDir, SW_FILE), serviceWorker(template, files));
    },
  };
}
