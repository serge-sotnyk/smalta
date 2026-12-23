// Draws the icons and the TV banner: `npm run icons` (needs Google Chrome).
// The results are committed, so the build and CI need no browser.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = resolve(import.meta.dirname, '../..');
const RES = 'android/app/src/main/res';

type Job = [path: string, call: 'icon' | 'banner', ...args: (string | number)[]];
const jobs: Job[] = [
  ['public/icons/icon-64.png', 'icon', 64, 'rounded'],
  ['public/icons/icon-180.png', 'icon', 180, 'square'],
  ['public/icons/icon-192.png', 'icon', 192, 'rounded'],
  ['public/icons/icon-512.png', 'icon', 512, 'rounded'],
  ['public/icons/icon-maskable-512.png', 'icon', 512, 'maskable'],
];
// Launcher icons: 48 dp, and 108 dp for the layer that newer launchers cut to their own shape.
for (const [density, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]] as const) {
  jobs.push([`${RES}/mipmap-${density}/ic_launcher.png`, 'icon', 48 * k, 'rounded']);
  jobs.push([`${RES}/mipmap-${density}/ic_launcher_foreground.png`, 'icon', 108 * k, 'foreground']);
}
for (const [folder, title] of [['', 'SMALTA'], ['-uk', 'СМАЛЬТА']] as const) {
  jobs.push([`${RES}/drawable${folder}-xhdpi/banner.png`, 'banner', 320, 180, title]);
  jobs.push([`${RES}/drawable${folder}-xxxhdpi/banner.png`, 'banner', 640, 360, title]);
}

const server = await createServer({ root: ROOT, server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5199/smalta/skins.html');
  await page.waitForSelector('.sample .actor'); // the fonts are loaded by then
  for (const [path, call, ...args] of jobs) {
    const url = await page.evaluate(async ([name, list]) => {
      const draw = (await import(/* @vite-ignore */ `${'/smalta'}/tools/icons/draw.ts`)) as Record<string, (...a: unknown[]) => HTMLCanvasElement>;
      return draw[name]!(...list).toDataURL('image/png');
    }, [call, args] as const);
    const file = resolve(ROOT, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(url.split(',')[1]!, 'base64'));
  }
  console.log(`${jobs.length} pictures`);
} finally {
  await browser.close();
  await server.close();
}
