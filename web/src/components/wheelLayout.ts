import { WHEEL, type FeelingNode } from '../../../shared/feelings';

export type Wedge = {
  path: string[];
  depth: number; // ring index from the centre, 0-based
  a0: number;
  a1: number; // radians, clockwise from 12 o'clock
  level: 1 | 2 | 3; // path.length
};

const ROOT: FeelingNode = { name: '', children: WHEEL };

export function nodeAt(path: string[]): FeelingNode {
  let n = ROOT;
  for (const name of path) {
    const next = n.children.find((c) => c.name === name);
    if (!next) throw new Error(`Not on the wheel: ${path.join('/')}`);
    n = next;
  }
  return n;
}

export const leaves = (n: FeelingNode): number =>
  n.children.length ? n.children.reduce((s, k) => s + leaves(k), 0) : 1;

export const height = (n: FeelingNode): number =>
  n.children.length ? 1 + Math.max(...n.children.map(height)) : 0;

/** Number of rings drawn when zoomed on `focus`. */
export const ringCount = (focus: string[]): number => height(nodeAt(focus));

/** `selected` if it has children, else its parent. */
export function focusOf(selected: string[]): string[] {
  if (selected.length === 0) return selected;
  return nodeAt(selected).children.length ? selected : selected.slice(0, -1);
}

/** Every descendant of `focus` down to the specific ring, weighted by specific words, spanning [0, 2π). */
export function wheelLayout(focus: string[]): Wedge[] {
  const out: Wedge[] = [];
  const walk = (node: FeelingNode, a0: number, a1: number, depth: number, abs: string[]) => {
    const total = leaves(node);
    let a = a0;
    for (const k of node.children) {
      const span = ((a1 - a0) * leaves(k)) / total;
      const path = [...abs, k.name];
      out.push({ path, depth, a0: a, a1: a + span, level: path.length as 1 | 2 | 3 });
      walk(k, a, a + span, depth + 1, path);
      a += span;
    }
  };
  walk(nodeAt(focus), 0, Math.PI * 2, 0, focus);
  return out;
}

const pol = (c: number, r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;

/** SVG `d` for an annular sector; a full circle is capped just under 2π. */
export function sectorPath(a0: number, a1: number, rInner: number, rOuter: number, c: number): string {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return (
    `M${pol(c, rOuter, a0)} A${rOuter} ${rOuter} 0 ${big} 1 ${pol(c, rOuter, a1)}` +
    ` L${pol(c, rInner, a1)} A${rInner} ${rInner} 0 ${big} 0 ${pol(c, rInner, a0)} Z`
  );
}
