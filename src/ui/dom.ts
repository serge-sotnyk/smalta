// Small helpers instead of a UI framework.

type Attrs = Record<string, string | number | boolean | null | undefined | ((e: never) => void)>;
type Child = Node | string | null | undefined | false;

/** h('button.primary', { onclick }, 'Play'): an element with classes, attributes and children. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name!) as HTMLElementTagNameMap[K];
  if (classes.length > 0) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as unknown as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function place(el: HTMLElement, r: { x: number; y: number; w: number; h: number }): void {
  Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}
