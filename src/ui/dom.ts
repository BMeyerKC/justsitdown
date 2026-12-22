/** Makes an element. A string sets its class, an object sets any of its properties. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: string | Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), typeof props === 'string' ? { className: props } : props);
  node.append(...children);
  return node;
}

export function svg(tag: string, attrs: Record<string, string>, ...children: Element[]): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// The setters below run every frame, so they touch the page only when something changed.

export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function setAttr(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

export function setWidth(bar: HTMLElement, percent: number): void {
  const width = `${Math.round(percent)}%`;
  if (bar.style.width !== width) bar.style.width = width;
}
