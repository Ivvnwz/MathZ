const EXCLUDED = [
  '[aria-hidden="true"]',
  '[hidden]',
  '[data-page-read-ignore]',
  'script',
  'style',
  'noscript',
  'svg',
  'option',
  '.react-flow__minimap',
  '.react-flow__controls',
].join(', ');

function isVisible(element: Element): boolean {
  if (element.closest(EXCLUDED)) return false;

  let current: HTMLElement | null = element instanceof HTMLElement ? element : element.parentElement;
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    current = current.parentElement;
  }

  return true;
}

function controlText(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  if (!isVisible(control)) return '';

  const label = control.getAttribute('aria-label') ?? control.getAttribute('placeholder') ?? '';
  const value = control instanceof HTMLSelectElement
    ? control.selectedOptions[0]?.textContent?.trim() ?? ''
    : control.value.trim();

  if (control instanceof HTMLInputElement && control.type === 'range') return label ? `${label}: ${value}` : '';
  return [label, value].filter(Boolean).join(': ');
}

/** Reads the text currently visible on screen, in DOM order, for whole-page TTS. */
export function collectPageText(root: HTMLElement = document.body): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const text = node.textContent?.replace(/\s+/g, ' ').trim();
      if (!text || !node.parentElement || !isVisible(node.parentElement)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const parts: string[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
  }

  root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')
    .forEach((control) => {
      const text = controlText(control);
      if (text) parts.push(text);
    });

  return parts.join(' ').replace(/\s+([.,;:!?])/g, '$1').trim();
}
