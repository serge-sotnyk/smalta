// The controls menus are made of, and moving between them with arrows.
//
// Every control is one stop for the focus. Up and down go from line to line;
// left and right change a value, or go to the neighbour on the same line.

import { h } from './dom.ts';

/** Changes a control's value; false when it is at its end already. */
const adjusters = new WeakMap<HTMLElement, (dir: -1 | 1) => boolean>();

export function action(label: string, onclick: () => void, kind = ''): HTMLButtonElement {
  const b = h('button', { type: 'button', 'data-nav': true, onclick }, h('span.label', null, label));
  b.className = `button ${kind}`.trim();
  return b;
}

/** What a switch looks like: a loudspeaker or notes, with waves or a cross. */
export function soundIcon(kind: 'effects' | 'music', on: boolean): string {
  const shape = kind === 'effects'
    ? `<path d="M4 9v6h4l6 5V4L8 9z"/><path class="w" d="${on ? 'M17 8c2 2 2 6 0 8M20 5c4 4 4 10 0 14' : 'M16.5 8.5l6.5 7M23 8.5l-6.5 7'}"/>`
    : on
      ? '<path d="M8 6l12-3v3.6L8 9.6z"/><path class="w" d="M9 6v12M19 4v11.5"/><circle cx="6.8" cy="18" r="3.2"/><circle cx="16.8" cy="15.5" r="3.2"/>'
      : '<path d="M7 3l6 2.4v3.4L7 6.6z"/><path class="w" d="M8 4v13.5M15.5 8.5l6.5 7M22 8.5l-6.5 7"/><circle cx="5.8" cy="17.8" r="3.2"/>';
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
}

/** A button that is on or off. */
export function toggle(kind: 'effects' | 'music', label: string, on: boolean, onclick: () => void): HTMLButtonElement {
  const b = action(label, onclick, on ? 'toggle' : 'toggle off');
  b.setAttribute('aria-label', label);
  b.setAttribute('aria-pressed', String(on));
  b.insertAdjacentHTML('afterbegin', soundIcon(kind, on));
  return b;
}

export interface ChoiceOption<T> {
  value: T;
  label: string;
}

/** A row of values; `spin` shows one at a time between two arrows. */
export function choice<T>(label: string, options: readonly ChoiceOption<T>[], value: T, onpick: (v: T) => void, spin = false): HTMLElement {
  let at = Math.max(0, options.findIndex((o) => o.value === value));
  const pick = (i: number): void => {
    const next = Math.max(0, Math.min(options.length - 1, i));
    if (next === at) return;
    at = next;
    show();
    onpick(options[at]!.value);
  };
  const row = h('div.choice', { 'data-nav': true, tabindex: 0, role: 'radiogroup', 'aria-label': label });
  if (spin) row.classList.add('spin');
  const values = h('div.values');
  const show = (): void => {
    if (!spin) {
      [...values.children].forEach((el, i) => {
        el.classList.toggle('on', i === at);
        el.setAttribute('aria-checked', String(i === at));
      });
      return;
    }
    const arrow = (dir: -1 | 1): HTMLElement =>
      h('button.arrow', { type: 'button', tabindex: -1, 'aria-label': dir < 0 ? '←' : '→', disabled: at + dir < 0 || at + dir >= options.length, onclick: () => pick(at + dir) },
        dir < 0 ? '◂' : '▸');
    const dots = h('span.dots', { 'aria-hidden': 'true' }, ...options.map((_, i) => h(i === at ? 'i.on' : 'i')));
    values.replaceChildren(arrow(-1), h('span.value', { 'aria-live': 'polite' }, options[at]!.label, dots), arrow(1));
  };
  if (!spin) {
    options.forEach((o, i) => values.append(h('button.option', { type: 'button', tabindex: -1, role: 'radio', onclick: () => pick(i) }, o.label)));
  }
  show();
  row.append(h('span.caption', null, label), values);
  // A click anywhere on the row takes the focus there, so the arrows go on from it.
  row.addEventListener('click', () => row.focus());
  adjusters.set(row, (dir) => {
    const before = at;
    pick(at + dir);
    return at !== before;
  });
  row.addEventListener('activate', () => pick(at + 1 < options.length ? at + 1 : 0));
  return row;
}

/** A switch with a volume: OK turns it on and off, left and right change the volume. */
export function volume(kind: 'effects' | 'music', label: string, steps: number, value: { on: boolean; volume: number }, onchange: (v: { on: boolean; volume: number }) => void): HTMLElement {
  const v = { ...value };
  const row = h('div.choice.volume', { 'data-nav': true, tabindex: 0, role: 'slider', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': steps });
  const speaker = h('button.speaker', { type: 'button', tabindex: -1, 'aria-label': label });
  const bars = h('div.bars');
  const show = (): void => {
    row.classList.toggle('muted', !v.on);
    row.setAttribute('aria-valuenow', String(v.on ? v.volume : 0));
    speaker.innerHTML = soundIcon(kind, v.on);
    [...bars.children].forEach((b, i) => b.classList.toggle('on', v.on && i < v.volume));
  };
  const set = (on: boolean, level: number): void => {
    v.on = on;
    v.volume = level;
    show();
    onchange({ ...v });
  };
  for (let i = 0; i < steps; i++) bars.append(h('button.bar', { type: 'button', tabindex: -1, 'aria-label': String(i + 1), onclick: () => set(true, i + 1) }));
  speaker.addEventListener('click', () => set(!v.on, v.volume));
  show();
  row.append(h('span.caption', null, label), h('div.values', null, speaker, bars));
  row.addEventListener('click', () => row.focus());
  adjusters.set(row, (dir) => {
    if (dir < 0 && v.volume === 1) set(false, 1);
    else if (dir > 0 && !v.on) set(true, v.volume);
    else set(v.on, Math.max(1, Math.min(steps, v.volume + dir)));
    return true;
  });
  row.addEventListener('activate', () => set(!v.on, v.volume));
  return row;
}

/** Buttons side by side: one line for the up and down arrows. */
export const line = (...items: (HTMLElement | false | null)[]): HTMLElement => h('div.line', null, ...items);

export function navigable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-nav]')].filter((el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled);
}

const lineOf = (el: HTMLElement): Element => el.closest('.line, [data-line]') ?? el;

/** Handles an arrow or OK inside a menu. Returns true if the key was used. */
export function navigate(root: HTMLElement, key: string): boolean {
  const items = navigable(root);
  if (items.length === 0) return false;
  const focused = document.activeElement as HTMLElement | null;
  const at = focused ? items.findIndex((el) => el === focused || el.contains(focused)) : -1;
  const here = items[at];
  if (!here) {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) return false;
    (root.querySelector<HTMLElement>('[data-nav][data-default]') ?? items[0]!).focus();
    return true;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const dir = key === 'ArrowLeft' ? -1 : 1;
    const adjust = adjusters.get(here);
    if (adjust?.(dir)) return true;
    const next = items[at + dir];
    if (next && lineOf(next) === lineOf(here)) next.focus();
    return true;
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const dir = key === 'ArrowUp' ? -1 : 1;
    let i = at + dir;
    while (items[i] && lineOf(items[i]!) === lineOf(here)) i += dir;
    let next = items[i];
    if (!next) next = dir > 0 ? items[0]! : items[items.length - 1]!; // around the end
    if (lineOf(next) === lineOf(here)) {
      // There is only this line (pause and speed while two bots play): go along it.
      items[(at + dir + items.length) % items.length]!.focus();
      return true;
    }
    // Entering a line of buttons: the one closest above or below.
    const mates = items.filter((el) => lineOf(el) === lineOf(next!));
    const x = here.getBoundingClientRect().left + here.offsetWidth / 2;
    const far = (el: HTMLElement): number => Math.abs(el.getBoundingClientRect().left + el.offsetWidth / 2 - x);
    mates.sort((a, b) => far(a) - far(b));
    mates[0]!.focus();
    return true;
  }
  if (key === 'Enter' || key === ' ') {
    if (adjusters.has(here)) here.dispatchEvent(new Event('activate'));
    else here.click();
    return true;
  }
  return false;
}
