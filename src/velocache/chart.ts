import { el, percent } from '../shared/page';
import { POINTS, WARMUP } from './sim';
import type { Answer } from './worker';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attributes: Record<string, string | number>, text = '') {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  node.textContent = text;
  return node;
}

let last: { box: HTMLElement; answer: Answer } | undefined;
let width = 0;
new ResizeObserver(() => {
  if (last && last.box.clientWidth !== width) chart(last.box, last.answer);
}).observe(document.documentElement);

/** The share answered from the cache, over the whole run. */
export function chart(box: HTMLElement, answer: Answer) {
  last = { box, answer };
  width = box.clientWidth;
  const narrow = width < 600;
  const height = narrow ? 240 : 320, left = 44, right = narrow ? 12 : 150, top = 26, bottom = 34;
  const most = Math.max(...answer.lru.curve, ...answer.rule.curve, 0.1);
  const high = Math.min(1, Math.ceil(most * 10) / 10);
  const x = (i: number) => left + (i / (POINTS - 1)) * (width - left - right);
  const y = (v: number) => top + (1 - v / high) * (height - top - bottom);
  const lines = [
    { name: 'Store everything', className: 'lru', curve: answer.lru.curve },
    { name: 'Choose', className: 'rule', curve: answer.rule.curve },
  ];
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, height, role: 'img', 'aria-label': 'Share of requests answered from the cache over the run, for both methods. The totals are in the table below.' });
  const step = high > 0.5 ? 0.2 : 0.1;
  for (let v = 0; v <= high + 1e-9; v += step) {
    root.append(svg('line', { class: 'grid', x1: left, x2: width - right, y1: y(v), y2: y(v) }), svg('text', { x: left - 10, y: y(v) + 4, 'text-anchor': 'end' }, `${Math.round(v * 100)}%`));
  }
  const warm = x(WARMUP * (POINTS - 1));
  root.append(
    svg('line', { class: 'grid', x1: warm, x2: warm, y1: top, y2: height - bottom }),
    svg('text', { x: warm + 6, y: top - 10 }, 'Counted from here'),
    svg('text', { x: left, y: height - 8 }, 'First request'),
    svg('text', { x: width - right, y: height - 8, 'text-anchor': 'end' }, `${Math.round(answer.requests / 1000).toLocaleString('en')} thousand`));
  for (const l of lines) {
    root.append(svg('path', { class: `line ${l.className}`, d: l.curve.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('') }));
  }
  if (!narrow) {
    // The names stand at the ends of the lines, and keep apart when the lines meet.
    const ends = lines.map(l => ({ name: l.name, at: y(l.curve.slice(-5).reduce((a, b) => a + b, 0) / 5) })).sort((a, b) => a.at - b.at);
    if (ends[1]!.at - ends[0]!.at < 22) {
      const middle = (ends[0]!.at + ends[1]!.at) / 2;
      ends[0]!.at = middle - 11;
      ends[1]!.at = middle + 11;
    }
    for (const e of ends) root.append(svg('text', { class: 'name', x: width - right + 12, y: e.at + 5 }, e.name));
  }

  const cross = svg('line', { class: 'cross', y1: top, y2: height - bottom, visibility: 'hidden' });
  root.append(cross);
  const tip = el('div', 'tip');
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
  root.addEventListener('pointermove', e => {
    const i = Math.round(((e.clientX - root.getBoundingClientRect().left - left) / (width - left - right)) * (POINTS - 1));
    if (i < 0 || i >= POINTS) return hide();
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    cross.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('div', '', el('b', '', percent(answer.rule.curve[i]!)), ' choose'), el('div', '', el('b', '', percent(answer.lru.curve[i]!)), ' store everything'));
    tip.hidden = false;
    const wide = tip.offsetWidth;
    tip.style.left = `${x(i) + 12 + wide > width ? x(i) - 12 - wide : x(i) + 12}px`;
  });
  root.addEventListener('pointerleave', hide);
  const key = el('div', 'legend', ...lines.map(l => el('span', l.className, l.name)));
  box.replaceChildren(key, root, tip);
}
