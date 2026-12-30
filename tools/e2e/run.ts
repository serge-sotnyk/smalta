// Plays the built game in Google Chrome with every kind of control and on
// every screen size: `npm run build && npm run e2e`. Real timings, about a
// minute; the scenarios run side by side. Screenshots go to .e2e/.
//
//   npm run e2e -- remote touch     only the scenarios whose names contain these words

import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';
import { preview } from 'vite';

const ROOT = resolve(import.meta.dirname, '../..');
const SHOTS = resolve(ROOT, '.e2e');
const PORT = 4197;
const SITE = `http://localhost:${PORT}/smalta/`;
/** Scenarios at a time: enough to be quick, few enough to keep the timings honest. */
const AT_ONCE = 5;

interface Setup extends BrowserContextOptions {
  settings?: Record<string, unknown>;
  query?: string;
}

class Game {
  readonly problems: string[] = [];
  /** Console messages that a scenario causes on purpose. */
  expected = /registration blocked by Playwright/;

  constructor(readonly page: Page, private readonly name: string) {
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !this.expected.test(m.text()) && this.problems.push(`console: ${m.text()}`));
    page.on('pageerror', (e) => this.problems.push(`error: ${e.stack ?? e.message}`));
    page.on('request', (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && this.problems.push(`foreign request: ${r.url()}`));
  }

  check(ok: unknown, what: string): void {
    if (!ok) this.problems.push(what);
  }

  shot(tag: string): Promise<unknown> {
    return this.page.screenshot({ path: `${SHOTS}/${this.name}-${tag}.png` });
  }

  wait(ms: number): Promise<void> {
    return this.page.waitForTimeout(ms);
  }

  async keys(...names: string[]): Promise<void> {
    for (const k of names) {
      await this.page.keyboard.press(k);
      await this.wait(30);
    }
  }

  focused(): Promise<string> {
    return this.page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');
  }

  state() {
    return this.page.evaluate(() => {
      const text = (s: string): string[] => [...document.querySelectorAll(s)].map((e) => e.textContent ?? '');
      const visible = (s: string): boolean => !!document.querySelector<HTMLElement>(s)?.offsetParent || !!document.querySelector(s)?.getClientRects().length;
      return {
        score: text('.score').map(Number),
        status: text('.info .status'),
        human: visible('.palette') && !document.querySelector('.palette')!.classList.contains('waiting'),
        legal: [...document.querySelectorAll('.stone')].map((e) => e.getAttribute('aria-disabled') === 'false'),
        plus: text('.stone .plus').join(''),
        over: visible('.result'),
        verdict: text('.verdict').join(''),
        panel: visible('.panel') ? document.querySelector('.panel')!.className : '',
      };
    });
  }

  /** What the switches show and what is remembered: "music effects", + on, - off. */
  sounds(): Promise<string> {
    return this.page.evaluate(() => {
      const shown = [...document.querySelectorAll('.sound-button')].map((b) => (b.getAttribute('aria-pressed') === 'true' ? '+' : '-')).join('');
      const s = JSON.parse(localStorage['smalta.settings'] ?? '{}');
      const kept = [s.music, s.effects].map((v) => (v?.on === false ? '-' : '+')).join('');
      return shown === kept ? shown : `${shown} shown, ${kept} kept`;
    });
  }

  /** Waits for a person's turn or the end; false when the game is over. */
  async turn(): Promise<boolean> {
    await this.page.waitForFunction(() => {
      const shown = (s: string): boolean => !!document.querySelector(s)?.getClientRects().length;
      return shown('.result') || (shown('.palette') && !document.querySelector('.palette')!.classList.contains('waiting'));
    }, undefined, { timeout: 15000 });
    await this.wait(240); // presses right after the turn has passed are ignored on purpose
    return !(await this.state()).over;
  }

  /** Nothing scrolls, nothing sticks out of the screen, the layers of the board match. */
  async fits(where: string): Promise<void> {
    const out = await this.page.evaluate(() => {
      const bad: string[] = [];
      const page = document.documentElement;
      if (page.scrollWidth > innerWidth || page.scrollHeight > innerHeight) bad.push('the page scrolls');
      for (const e of document.querySelectorAll('.button, .choice, .option, .info > *, .stone, .menu-button, .verdict, .rule-list li, .panel h2, .panel .note, .title, figcaption, .actor, .layer.strip')) {
        const r = e.getBoundingClientRect();
        if (r.width > 0 && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) bad.push(`${e.className || e.tagName} sticks out`);
      }
      for (const e of document.querySelectorAll('.info > *, .option, .label, .caption')) {
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push(`"${e.textContent}" is cut`);
      }
      // A menu keeps the margin of its panel: some TVs cut the edges off.
      for (const e of document.querySelectorAll('.panel > .menu')) {
        const [r, panel] = [e.getBoundingClientRect(), e.parentElement!.getBoundingClientRect()];
        const { paddingTop, paddingBottom } = getComputedStyle(e.parentElement!);
        if (r.top < panel.top + parseFloat(paddingTop) - 1 || r.bottom > panel.bottom - parseFloat(paddingBottom) + 1) bad.push('the menu lies on the margin of the screen');
      }
      // The layers of the board lie exactly on each other: no style of the page may move or squeeze one of them.
      for (const e of document.querySelectorAll<HTMLElement>('.view .layer, .view .actor')) {
        const r = e.getBoundingClientRect();
        const view = e.parentElement!.getBoundingClientRect();
        const { left, top, width, height } = e.style;
        const off = [r.left - view.left, r.top - view.top, r.width, r.height].map((v, i) => Math.abs(v - parseFloat([left, top, width, height][i]!)));
        if (!(Math.max(...off) < 0.5)) bad.push(`${e.className} is not where the view has put it`);
      }
      return [...new Set(bad)];
    });
    for (const o of out) this.problems.push(`${where}: ${o}`);
  }
}

/** Whether the focus is on the pause button of a game between bots. */
const onPause = (g: Game): Promise<boolean> => g.page.evaluate(() => document.activeElement?.matches('.transport button') ?? false);

type Scenario = [name: string, setup: Setup, run: (g: Game, browser: Browser) => Promise<void>];

const SCREENS = [[360, 740], [740, 360], [768, 1024], [1366, 768], [1920, 1080]] as const;
const quick = { n: 8, level: 1, language: 'uk' };

/** The greedy choice as a mouse user finds it: by looking at what every colour gives. */
async function hoverBest(g: Game): Promise<number> {
  const { legal } = await g.state();
  let best = -1;
  let gain = -1;
  for (let c = 0; c < legal.length; c++) {
    if (!legal[c]) continue;
    await g.page.locator('.stone').nth(c).hover();
    const n = Number((await g.state()).plus);
    if (n > gain) [best, gain] = [c, n];
  }
  g.check(gain >= 0, 'hovering a colour shows no gain');
  return best;
}

const scenarios: Scenario[] = [
  ['mouse', { viewport: { width: 1366, height: 768 }, settings: quick }, async (g) => {
    await g.page.click('.button.play');
    let moves = 0;
    while (await g.turn()) {
      const before = (await g.state()).score;
      if (moves === 0) {
        await g.page.locator('.sound-button').nth(0).click();
        g.check(await g.sounds() === '-+', `after a click on the music: ${await g.sounds()}`);
        await g.page.locator('.sound-button').nth(1).click();
        g.check(await g.sounds() === '--', `after a click on the sounds: ${await g.sounds()}`);
        await g.shot('silent');
        await g.page.locator('.sound-button').nth(0).click();
        g.check(await g.sounds() === '+-', `after another click on the music: ${await g.sounds()}`);
      }
      if (moves === 1) {
        // Over the board: the group under the pointer lights up, a click takes it.
        const box = (await g.page.locator('.board-touch').boundingBox())!;
        let found = false;
        for (let i = 0; i < 64 && !found; i++) {
          await g.page.mouse.move(box.x + (((i % 8) + 0.5) * box.width) / 8, box.y + ((Math.floor(i / 8) + 0.5) * box.height) / 8);
          found = (await g.state()).plus !== '';
        }
        g.check(found, 'no tile of the board answers to the mouse');
        await g.shot('hover');
        await g.page.mouse.down();
        await g.page.mouse.up();
      } else await g.page.locator('.stone').nth(await hoverBest(g)).click();
      await g.wait(60);
      g.check((await g.state()).score[0]! >= before[0]!, 'a move lost territory');
      moves++;
    }
    await g.shot('end');
    const { verdict, score } = await g.state();
    g.check(/Перемога|Поразка|Нічия/.test(verdict), `no verdict: "${verdict}"`);
    g.check(score[0]! + score[1]! <= 64 && Math.max(...score) >= 32, `strange score ${score}`);
    await g.page.click('.result .button >> nth=0');
    await g.wait(300);
    g.check(!(await g.state()).over, 'a new game does not start');
  }],

  // The mouse already waits over the next tile while the other player moves: the tile lights up without another movement.
  ['still-mouse', { viewport: { width: 1366, height: 768 }, query: '?seed=7&n=8&colors=7', settings: { ...quick, version: 2, first: 'me' } }, async (g) => {
    await g.page.click('.button.play');
    const shown = (): Promise<string> => g.page.evaluate(() => {
      const lit = document.querySelector('.layer.hint')!.classList.contains('on');
      return `${[...document.querySelectorAll('.stone .plus')].map((e) => e.textContent || '-').join('')}${lit ? ' lit' : ''}`;
    });
    const box = (await g.page.locator('.board-touch').boundingBox())!;
    const tile = (x: number, y: number) => [box.x + ((x + 0.5) * box.width) / 8, box.y + ((y + 0.5) * box.height) / 8] as const;
    const seen = { board: 0, palette: 0 };
    for (let i = 0; i < 4 && (await g.turn()); i++) {
      const where = i % 2 ? 'palette' : 'board';
      await g.page.locator('.stone').nth(await hoverBest(g)).click();
      // Straight to the next place, before the answer, and no movement after that.
      const legal = (await g.state()).legal;
      const [x, y] = where === 'board' ? tile(1 + (i >> 1), 1 + (i >> 1)) : await g.page.locator('.stone').nth(legal.indexOf(true)).boundingBox().then((b) => [b!.x + b!.width / 2, b!.y + b!.height / 2] as const);
      await g.page.mouse.move(x, y);
      if (!(await g.turn())) break;
      await g.wait(900);
      const still = await shown();
      if (i < 2) await g.shot(where);
      await g.page.mouse.move(x + 2, y + 1);
      await g.wait(60);
      const nudged = await shown();
      g.check(still === nudged, `${where}, move ${i + 1}: "${still}" under a still mouse, "${nudged}" after a small movement`);
      if (nudged.includes('lit')) seen[where]++;
    }
    g.check(seen.board > 0 && seen.palette > 0, `the mouse never waited over something to take: ${JSON.stringify(seen)}`);
  }],

  ['touch', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, settings: { ...quick, skin: 'paper' } }, async (g) => {
    await g.page.tap('.button.play');
    await g.turn();
    const box = (await g.page.locator('.board-touch').boundingBox())!;
    const tap = (i: number): Promise<void> => g.page.touchscreen.tap(box.x + (((i % 8) + 0.5) * box.width) / 8, box.y + ((Math.floor(i / 8) + 0.5) * box.height) / 8);
    // The first tap shows, a tap far away hides, two taps on the same tile move.
    let cell = -1;
    for (const i of [1, 8, 2, 16, 9, 3, 24, 10, 17]) {
      await tap(i);
      if ((await g.state()).plus !== '') {
        cell = i;
        break;
      }
    }
    g.check(cell >= 0, 'a tap on a reachable tile shows nothing');
    const before = (await g.state()).score[0]!;
    await g.shot('first-tap');
    await tap(63);
    g.check((await g.state()).plus === '', 'a tap elsewhere does not hide the preview');
    g.check((await g.state()).score[0] === before, 'one tap already moved');
    await tap(cell);
    await tap(cell);
    await g.wait(50);
    g.check((await g.state()).score[0]! > before, 'the second tap does not move');
    // The palette: one tap is a move.
    while (await g.turn()) {
      const { legal } = await g.state();
      const colors = legal.flatMap((ok, c) => (ok ? [c] : []));
      await g.page.locator('.stone').nth(colors[Math.floor(Math.random() * colors.length)]!).tap();
      await g.wait(40);
      g.check(!(await g.state()).human, 'a tap in the palette is not a move');
    }
    await g.shot('end');
  }],

  ['keyboard', { viewport: { width: 740, height: 360 }, settings: { ...quick, skin: 'stitch' } }, async (g) => {
    await g.keys('Enter');
    await g.turn();
    await g.keys('KeyM');
    g.check(await g.sounds() === '-+', `M: ${await g.sounds()}`);
    await g.keys('KeyS', 'KeyM', 'Escape', 'KeyS', 'Escape');
    g.check(await g.sounds() === '++' && (await g.state()).panel === '', `S, M, and S in the menu: ${await g.sounds()}`);
    while (await g.turn()) {
      const { legal } = await g.state();
      const taken = legal.indexOf(false);
      const score = (await g.state()).score.join();
      await g.keys(String(taken + 1));
      g.check((await g.state()).score.join() === score, 'a taken colour was accepted');
      const colors = legal.flatMap((ok, c) => (ok ? [c] : []));
      await g.keys(String(colors[Math.floor(Math.random() * colors.length)]! + 1));
      const after = await g.state();
      g.check(!after.human, 'a digit is not a move');
      // Out of turn: ignored and not remembered.
      await g.keys('3', '4', '5', 'Enter');
      g.check((await g.state()).score[0] === after.score[0], 'a press out of turn counted');
    }
    await g.shot('end');
  }],

  ['remote', { viewport: { width: 960, height: 540 }, query: '?tv=1', locale: 'en-US' }, async (g) => {
    // Only arrows, OK and Back, from the first screen to the result and through every menu.
    g.check(await g.focused() === 'Play', `the focus starts on "${await g.focused()}"`);
    await g.shot('home');
    await g.fits('home');
    await g.keys('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft'); // mode, opponent, first move, size: 8×8
    g.check(await g.focused() === 'Board', `the fourth control is "${await g.focused()}"`);
    await g.keys('ArrowDown', 'Enter');
    await g.fits('settings');
    await g.shot('settings');
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      seen.add(await g.focused());
      await g.keys('ArrowDown');
    }
    for (const label of ['Look', 'Tile marks', 'Sounds', 'Music', 'Colours', 'Language', 'Back']) g.check(seen.has(label), `"${label}" cannot be reached with arrows`);
    await g.keys('Escape', 'ArrowUp', 'ArrowRight', 'Enter');
    await g.fits('rules');
    await g.shot('rules');
    await g.keys('Escape');
    for (let i = 0; i < 6 && (await g.focused()) !== 'Play'; i++) await g.keys('ArrowUp');
    await g.keys('Enter');
    let moves = 0;
    while (await g.turn()) {
      await g.wait(500); // the capture of the colour under the cursor shows by itself
      if (moves === 1) {
        await g.shot('cursor');
        await g.keys('Escape');
        g.check((await g.state()).panel.includes('pause'), 'Back does not open the menu');
        await g.fits('pause');
        await g.keys('ArrowDown', 'Enter');
        g.check(await g.sounds() === '-+' && await g.focused() === 'Music', `the music cannot be switched off with a remote: ${await g.sounds()}, focus on "${await g.focused()}"`);
        await g.shot('pause');
        await g.keys('ArrowRight', 'Enter', 'ArrowLeft', 'Enter');
        g.check(await g.sounds() === '+-', `the switches of the menu: ${await g.sounds()}`);
        await g.keys('Escape');
        await g.wait(300);
      }
      const { legal } = await g.state();
      // Look round all the colours once, then take the best.
      let best = 0;
      let at = 0;
      const count = legal.filter(Boolean).length;
      for (let i = 0; i < count; i++) {
        const n = Number((await g.state()).plus);
        if (n > best) [best, at] = [n, i];
        await g.keys('ArrowRight');
      }
      for (let i = 0; i < at; i++) await g.keys('ArrowRight');
      const plus = Number((await g.state()).plus);
      const before = (await g.state()).score[0]!;
      await g.keys('Enter');
      const after = await g.state();
      g.check(after.score[0] === before + plus, `OK took ${after.score[0]! - before} instead of the shown ${plus}`);
      moves++;
    }
    await g.shot('end');
    g.check(await g.focused() === 'Play again', `after the game the focus is on "${await g.focused()}"`);
    await g.keys('ArrowRight', 'Enter');
    await g.wait(300);
    g.check(!(await g.state()).over, '"Same board" does not start a game');
    await g.keys('Escape', 'ArrowUp');
    await g.keys('Enter');
    g.check((await g.state()).panel.includes('home'), 'the last button of the menu does not lead home');
  }],

  ['resume', { viewport: { width: 1366, height: 768 }, settings: quick }, async (g) => {
    await g.page.click('.button.play');
    for (let i = 0; i < 3; i++) {
      await g.turn();
      await g.page.locator('.stone').nth(await hoverBest(g)).click();
    }
    await g.turn();
    const { score } = await g.state();
    await g.page.reload();
    await g.page.waitForSelector('.button.play');
    g.check(await g.focused() === 'Продовжити', `after a restart the first button is "${await g.focused()}"`);
    await g.keys('Enter');
    await g.turn();
    g.check((await g.state()).score.join() === score.join(), 'the resumed game has another score');
    // Another skin in the middle of the game.
    for (const skin of ['Вишивка', 'Макет']) {
      await g.keys('Escape');
      await g.page.click('.panel .button:has-text("Налаштування")');
      await g.page.click(`.option:has-text("${skin}")`);
      await g.wait(100);
      await g.keys('Escape', 'Escape');
      await g.wait(400);
      g.check((await g.state()).score.join() === score.join(), `the score changed with the skin "${skin}"`);
      await g.shot(`skin-${skin === 'Макет' ? 'paper' : 'stitch'}`);
    }
    await g.page.locator('.stone').nth(await hoverBest(g)).click();
    await g.wait(100);
    g.check((await g.state()).score[0]! > score[0]!, 'no move after the change of skin');
    // A page left at the very start of a game has nothing to resume.
  }],

  ['first-move', { viewport: { width: 1366, height: 768 }, settings: quick }, async (g) => {
    for (const [choice, first] of [['Твій', 0], ['Суперника', 1], ['Твій', 0], ['Суперника', 1]] as const) {
      await g.page.click(`.option:has-text("${choice}")`);
      await g.fits('home');
      await g.page.locator('.button.play').last().click(); // the first one goes on with the saved game, if there is one
      await g.wait(250);
      const lot = await g.page.evaluate(() => document.querySelector('.lot-text')?.textContent ?? '');
      g.check(lot === (first === 0 ? 'Твій перший хід' : 'Хом’як: перший хід'), `"${choice}": "${lot}"`);
      if (choice === 'Суперника') await g.shot('settled');
      await g.turn();
      const marks = await g.page.evaluate(() => [...document.querySelectorAll('.first')].map((e) => e.textContent));
      g.check(marks.join('|') === (first === 0 ? 'починаєш|' : '|починає'), `"${choice}": the marks are "${marks.join('|')}"`);
      const moved = (await g.page.evaluate(() => (JSON.parse(localStorage['smalta.game']) as { moves: number[] }).moves.length));
      g.check(moved === first, `"${choice}": ${moved} moves before the person's turn`);
      await g.keys('Escape');
      await g.page.click('.panel .button:has-text("Головне меню")');
    }
  }],

  // Every opponent has a description of its own; the longest one must not push the menu off the smallest screen.
  ...(['uk', 'en'] as const).flatMap((language) => ([[320, 568], [568, 320]] as const).map(([width, height]): Scenario => [
    `opponents-${width}x${height}-${language}`, { viewport: { width, height }, settings: { ...quick, version: 2, level: 0, language } }, async (g) => {
      for (let level = 1; level <= 10; level++) {
        const shown = await g.page.evaluate(() => document.querySelector('.menu')?.textContent ?? '');
        g.check(shown.includes(`${level}. `), `level ${level} is not on the menu`);
        await g.fits(`home, level ${level}`);
        await g.page.focus(`[aria-label^="${language === 'uk' ? 'Суперник' : 'Opponent'}"]`);
        await g.keys('ArrowRight');
      }
    },
  ])),

  ['six-levels', { viewport: { width: 1366, height: 768 }, settings: { n: 8, level: 5, language: 'uk' } }, async (g) => {
    // Settings and a game saved when there were six levels: the Dragon was the sixth.
    await g.page.evaluate(() => (localStorage['smalta.game'] = JSON.stringify({ version: 1, seed: 194, n: 8, colors: 7, first: 0, sides: [{ kind: 'human' }, { kind: 'bot', level: 2 }], moves: [4, 6] })));
    await g.page.reload();
    await g.page.waitForSelector('.button.play');
    const name = (): Promise<string> => g.page.evaluate(() => document.querySelector('.cast .p1 b')?.textContent ?? '');
    g.check(await name() === 'Змій', `the opponent of the old settings is "${await name()}"`);
    await g.shot('home');
    await g.keys('Enter');
    await g.turn();
    const inGame = await g.page.evaluate(() => document.querySelector('.info.p1 .name')?.textContent);
    g.check(inGame === 'Сова', `the opponent of the old game is "${inGame}"`);
  }],

  ['two-players', { viewport: { width: 768, height: 1024 }, settings: { ...quick, mode: 'two' } }, async (g) => {
    await g.keys('Enter');
    let moves = 0;
    const seen = new Set<number>();
    while (await g.turn()) {
      const before = await g.state();
      seen.add(before.status.findIndex((s) => s !== ''));
      if (before.plus === '') await g.keys('ArrowRight');
      for (let i = 0; i < moves % 3; i++) await g.keys('ArrowRight');
      await g.keys('Enter');
      moves++;
      if (moves > 90) break;
    }
    g.check(seen.size === 2, 'the turn does not pass between the players');
    g.check((await g.state()).over, 'the game of two does not end');
    await g.shot('end');
  }],

  ['watch', { viewport: { width: 1366, height: 768 }, settings: { ...quick, mode: 'watch', pace: 3, skin: 'stitch' } }, async (g) => {
    await g.page.click('.button.play');
    await g.wait(3500);
    await g.shot('game');
    await g.page.click('.transport .button');
    await g.wait(300);
    const held = (await g.state()).score.join();
    await g.wait(1500);
    g.check((await g.state()).score.join() === held, 'the pause does not hold the bots');
    await g.page.click('.transport .button');
    await g.page.click('.transport .option >> nth=3');
    await g.page.waitForFunction(() => !!document.querySelector('.result')?.getClientRects().length, undefined, { timeout: 25000 });
    g.check((await g.state()).verdict.length > 5, 'no verdict');
    await g.shot('end');
  }],

  ['watch-remote', { viewport: { width: 1366, height: 768 }, settings: { ...quick, mode: 'watch', pace: 1 } }, async (g) => {
    await g.keys('Enter');
    await g.wait(2500);
    // From the speed to the pause, with either pair of arrows.
    for (const [away, back] of [['ArrowUp', 'ArrowDown'], ['ArrowLeft', 'ArrowRight']] as const) {
      for (let i = 0; i < 6 && !(await onPause(g)); i++) await g.keys(away);
      g.check(await onPause(g), `${away} does not reach the pause`);
      for (let i = 0; i < 6 && (await onPause(g)); i++) await g.keys(back);
      g.check(!(await onPause(g)), `${back} does not leave the pause`);
    }
    for (let i = 0; i < 6 && !(await onPause(g)); i++) await g.keys('ArrowUp');
    await g.keys('Enter');
    await g.wait(300);
    const held = (await g.state()).score.join();
    await g.wait(2000);
    g.check((await g.state()).score.join() === held, 'the pause from the remote does not hold the bots');
  }],

  ['two-tabs', { viewport: { width: 1366, height: 768 }, settings: quick }, async (g) => {
    const moves = (): Promise<number> => g.page.evaluate(() => (JSON.parse(localStorage.getItem('smalta.game') ?? '{"moves":[]}') as { moves: number[] }).moves.length);
    const step = async (): Promise<void> => {
      await g.turn();
      await g.page.locator('.stone').nth(await hoverBest(g)).click();
    };
    await g.page.click('.button.play');
    await step();
    await g.turn();
    // A second tab stays at the home screen while the game goes on in the first one.
    const other = await g.page.context().newPage();
    await other.goto(SITE);
    await other.waitForSelector('.button:has-text("Продовжити")');
    await g.page.bringToFront();
    await step();
    await g.turn();
    const before = await moves();
    await other.bringToFront();
    await other.click('.button:has-text("Продовжити")');
    await other.waitForFunction(() => !!document.querySelector('.palette')?.getClientRects().length);
    g.check((await moves()) === before, `the second tab went back from ${before} moves to ${await moves()}`);
    await other.close();
  }],

  ['no-fonts', { viewport: { width: 1366, height: 768 }, settings: quick, serviceWorkers: 'block' }, async (g) => {
    g.expected = /404|blocked by Playwright/;
    await g.page.route('**/*.woff2', (r) => r.fulfill({ status: 404, body: '' }));
    await g.page.reload();
    await g.page.waitForSelector('.button.play', { timeout: 5000 });
  }],

  ['lab-remote', { viewport: { width: 1366, height: 768 }, settings: quick }, async (g) => {
    await g.page.goto(`${SITE}skins.html`);
    await g.page.waitForSelector('.sample .actor');
    const onPick = (): Promise<boolean> => g.page.evaluate(() => !!document.activeElement?.closest('.pick'));
    for (let i = 0; i < 8 && !(await onPick()); i++) await g.keys('ArrowDown');
    g.check(await onPick(), 'the arrows do not reach the choice of a skin');
    await g.keys('ArrowRight');
    g.check(await onPick(), 'the arrow leaves the row of skins');
    const wanted = await g.page.evaluate(() => [...document.querySelectorAll('.pick')].indexOf(document.activeElement!.closest('.pick')!));
    await g.keys('Enter');
    await g.page.waitForSelector('.button.play', { timeout: 5000 });
    const skin = await g.page.evaluate(() => (JSON.parse(localStorage.getItem('smalta.settings')!) as { skin: string }).skin);
    g.check(skin === ['smalta', 'stitch', 'paper'][wanted], `chose skin ${wanted}, got "${skin}"`);
  }],

  ['offline', { viewport: { width: 1366, height: 768 }, settings: quick }, async (g) => {
    // The worker takes over the page once every file is in the cache.
    await g.page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15000 });
    const names = await g.page.evaluate(() => caches.keys());
    g.check(names.length === 1 && names[0]!.startsWith('smalta-'), `caches: ${names}`);
    await g.page.context().setOffline(true);
    await g.page.goto(`${SITE}?seed=77&n=8`);
    await g.page.waitForSelector('.button.play');
    g.check((await g.page.textContent('.button.play'))!.includes('77'), 'the shared board is not offered');
    await g.shot('home');
    await g.page.click('.button.play');
    for (let i = 0; i < 4 && (await g.turn()); i++) await g.page.locator('.stone').nth(await hoverBest(g)).click();
    g.check((await g.state()).score[1]! > 1, 'the bot does not move without a network');
    await g.page.goto(`${SITE}skins.html`);
    await g.page.waitForSelector('.sample .actor');
    const fonts = await g.page.evaluate(() => [...document.fonts].filter((f) => f.status === 'error').length);
    g.check(fonts === 0, 'fonts are missing offline');
  }],

  ['calm', { viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce', settings: { ...quick, icons: true } }, async (g) => {
    await g.page.click('.button.play');
    await g.turn();
    await g.page.locator('.stone').nth(await hoverBest(g)).click();
    await g.turn();
    await g.wait(900);
    // Nothing on the page may be moving now.
    const still = async (): Promise<string> => g.page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => (c.width ? c.toDataURL().length : 0)).join());
    const a = await still();
    await g.wait(700);
    g.check(a === (await still()), 'something moves in spite of reduced motion');
    await g.shot('icons');
    while (await g.turn()) await g.page.locator('.stone').nth(await hoverBest(g)).click();
    await g.shot('end');
  }],

  ...SCREENS.flatMap(([width, height]) => ['uk', 'en'].map((language): Scenario => [`screen-${width}x${height}-${language}`, { viewport: { width, height }, settings: { n: 16, language } }, async (g) => {
    for (const skin of ['smalta', 'stitch', 'paper']) {
      await g.page.evaluate(([s, l]) => (localStorage['smalta.settings'] = JSON.stringify({ n: 16, language: l, skin: s })), [skin, language]);
      await g.page.evaluate(() => localStorage.removeItem('smalta.game'));
      await g.page.reload();
      await g.page.waitForSelector('.button.play');
      await g.wait(150);
      await g.fits(`${skin} home`);
      for (const [i, panel] of [[1, 'settings'], [2, 'rules']] as const) {
        await g.page.locator('.panel .button').nth(i).click();
        await g.wait(60);
        await g.fits(`${skin} ${panel}`);
        await g.keys('Escape');
      }
      await g.page.click('.button.play');
      await g.turn();
      await g.page.locator('.stone').nth((await g.state()).legal.indexOf(true)).hover();
      await g.fits(`${skin} game`);
      if (language === 'uk') await g.shot(`${skin}`);
      await g.keys('Escape');
      await g.fits(`${skin} pause`);
    }
  }])),
];

async function main(words: string[]): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true }, logLevel: 'error' });
  const browser = await chromium.launch({ channel: 'chrome' });
  const queue = scenarios.filter(([name]) => words.length === 0 || words.some((w) => name.includes(w)));
  let failed = 0;
  const work = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, { settings, query = '', ...options }, run] = next;
      const t0 = Date.now();
      const context = await browser.newContext({ locale: 'uk-UA', ...options });
      if (settings) await context.addInitScript((s) => (localStorage['smalta.settings'] ??= JSON.stringify(s)), settings);
      // tsx names functions with a helper that the page does not have.
      await context.addInitScript('globalThis.__name = (f) => f');
      context.setDefaultTimeout(10000);
      const page = await context.newPage();
      const game = new Game(page, name);
      try {
        await page.goto(SITE + query);
        await page.waitForSelector('.button.play');
        await run(game, browser);
      } catch (e) {
        game.problems.push(String((e as Error).message));
        await game.shot('failure').catch(() => undefined);
      }
      await context.close();
      const seconds = ((Date.now() - t0) / 1000).toFixed(0);
      console.log(`${game.problems.length === 0 ? '✓' : '✗'} ${name} (${seconds} s)`);
      for (const p of new Set(game.problems)) console.log(`    ${p}`);
      if (game.problems.length > 0) failed++;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  await browser.close();
  await server.close();
  if (failed > 0) process.exitCode = 1;
}

await main(process.argv.slice(2));
