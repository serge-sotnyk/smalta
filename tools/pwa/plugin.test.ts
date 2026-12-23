import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { serviceWorker, webManifest } from './plugin.ts';

const template = readFileSync(resolve(import.meta.dirname, 'sw.js'), 'utf8');
const file = (path: string, text: string) => ({ path, bytes: new TextEncoder().encode(text) });
const FILES = [file('index.html', 'a'), file('assets/main.js', 'b')];

type Handler = (event: unknown) => void;

/** Runs the generated worker with a pretend cache storage. */
function boot(source: string, names: string[]) {
  const handlers: Record<string, Handler> = {};
  const stored = new Map(names.map((n) => [n, [] as string[]]));
  const context = {
    self: {
      addEventListener: (type: string, f: Handler) => (handlers[type] = f),
      clients: { claim: async () => undefined },
      registration: { scope: 'https://site.test/smalta/' },
      skipWaiting: () => undefined,
    },
    caches: {
      keys: async () => [...stored.keys()],
      delete: async (n: string) => stored.delete(n),
      open: async (n: string) => {
        if (!stored.has(n)) stored.set(n, []);
        return { addAll: async (list: { url: string }[]) => void stored.set(n, list.map((r) => r.url)) };
      },
    },
    Request: class {
      constructor(readonly url: string) {}
    },
  };
  runInNewContext(source, context);
  const run = async (type: string): Promise<void> => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[type]!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return { stored, run, handlers };
}

describe('the service worker', () => {
  it('caches the base address and every file of the build under a name of its own', async () => {
    const { stored, run } = boot(serviceWorker(template, FILES), []);
    await run('install');
    const [[name, urls]] = [...stored] as [[string, string[]]];
    expect(name).toMatch(/^smalta-[0-9a-f]{12}$/);
    expect(urls).toEqual(['./', 'index.html', 'assets/main.js']);
  });

  it('removes only its own old caches: other projects live on the same origin', async () => {
    const { stored, run } = boot(serviceWorker(template, FILES), ['ebody-0123456789ab', 'smalta-000000000000', 'something']);
    await run('install');
    await run('activate');
    const names = [...stored.keys()];
    expect(names).toContain('ebody-0123456789ab');
    expect(names).toContain('something');
    expect(names).not.toContain('smalta-000000000000');
    expect(names.filter((n) => n.startsWith('smalta-'))).toHaveLength(1);
  });

  it('leaves requests outside the game alone', () => {
    const { handlers } = boot(serviceWorker(template, FILES), []);
    let answered = false;
    handlers.fetch!({ request: { method: 'GET', url: 'https://site.test/ebody/' }, respondWith: () => (answered = true) });
    expect(answered).toBe(false);
  });

  it('gets a new version when any file changes, and the same one otherwise', () => {
    const version = (text: string): string => /const VERSION = "(\w+)"/.exec(serviceWorker(template, [...FILES, file('x', text)]))![1]!;
    expect(version('1')).toBe(version('1'));
    expect(version('2')).not.toBe(version('1'));
  });
});

describe('the web app manifest', () => {
  const m = webManifest('/smalta/') as { start_url: string; scope: string; orientation?: string; icons: { src: string; purpose?: string }[] };

  it('opens the game page and leaves the orientation to the device', () => {
    expect(m).toMatchObject({ start_url: '/smalta/', scope: '/smalta/', display: 'fullscreen' });
    expect(m.orientation).toBeUndefined();
  });

  it('names icons that exist, one of them maskable', () => {
    for (const icon of m.icons) expect(existsSync(resolve(import.meta.dirname, '../../public', icon.src)), icon.src).toBe(true);
    expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });
});
