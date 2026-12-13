// Small text helpers shared by the hover and the side panel.

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Escapes text, then turns `code` spans into <code> tags. */
export function inlineHtml(s: string): string {
  return escapeHtml(s).replace(/`([^`]+)`/g, '<code>$1</code>');
}

/** Splits the original error into [text, isHighlighted] pieces. */
export function highlightPieces(original: string, highlights: string[]): [string, boolean][] {
  const ranges: [number, number][] = [];
  for (const h of highlights) {
    if (!h) continue;
    let i = original.indexOf(h);
    while (i !== -1) {
      ranges.push([i, i + h.length]);
      i = original.indexOf(h, i + h.length);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  const out: [string, boolean][] = [];
  let pos = 0;
  for (const [a, b] of merged) {
    if (a > pos) out.push([original.slice(pos, a), false]);
    out.push([original.slice(a, b), true]);
    pos = b;
  }
  if (pos < original.length) out.push([original.slice(pos), false]);
  return out;
}

export const LEVEL_NAMES: Record<number, string> = {
  1: 'Full explanation',
  2: 'Explanation + real error',
  3: 'Real error only',
};

export const LEVEL_DESCRIPTIONS: Record<number, string> = {
  1: 'You see a plain-language explanation. The original error stays hidden unless you open it.',
  2: 'You see the explanation and the original error, with the parts worth reading highlighted.',
  3: 'You see the original error. Decode only explains it if you ask for a hint.',
};
