import { $, count, el, number } from '../shared/page';
import { analyse, type Repeat, type Request } from './log';
import example from './petclinic.log?raw';

/** The framed page is as tall as its content, so that there is only one scroll bar. It doesn't shrink while the report loads. */
const frame = $<HTMLIFrameElement>('#report');
let watching: ResizeObserver | undefined;
function fit() {
  const root = frame.contentDocument?.getElementById('root');
  if (!root) return;
  watching?.disconnect();
  watching = new ResizeObserver(() => { frame.style.height = `${Math.max(900, Math.ceil(root.getBoundingClientRect().height))}px`; });
  watching.observe(root);
}
frame.addEventListener('load', fit);
fit();

const log = $<HTMLTextAreaElement>('#log');
const found = $('#found');
const SHOWN = 12, TICKS = 400;

function advice(r: Repeat): string {
  const by = r.column ? ` by ${r.column}` : '';
  return r.identical
    ? `The same query on ${r.table}, with the same values. Asking once and keeping the answer for the request would do.`
    : `${r.table} is read${by} once for each value. A fetch join, an entity graph or a batch size could read them together.`;
}

function requestItem(r: Request, title: string): HTMLElement {
  const spare = r.repeats.reduce((sum, x) => sum + x.avoidable, 0);
  const ticks = el('div', 'ticks');
  ticks.setAttribute('aria-hidden', 'true');
  const all = Math.min(TICKS, r.statements.length);
  const extra = Math.round((spare / r.statements.length) * all);
  for (let i = 0; i < all; i++) ticks.append(el('i', i >= all - extra ? 'extra' : ''));
  const heading = el('h3', '', title, el('span', '', `${count(r.statements.length, 'query', 'queries')}, ${number(spare)} not needed`));
  const repeats = el('div', 'repeats');
  for (const x of r.repeats) {
    repeats.append(el('div', '', el('p', '', el('b', '', `${number(x.times)} times. `), advice(x)), el('pre', '', x.shape)));
  }
  return el('li', '', heading, ticks, repeats);
}

function find() {
  const { requests, statements, avoidable, timed } = analyse(log.value);
  if (statements === 0) {
    found.replaceChildren(el('p', '', 'I found no SQL in this text. Lines should start with “Hibernate:”, contain “org.hibernate.SQL”, or be plain SQL, one query per line.'));
    return;
  }
  const bad = requests.map((r, i) => ({ r, at: i + 1 })).filter(x => x.r.repeats.length > 0);
  if (bad.length === 0) {
    found.replaceChildren(
      el('p', 'big', `${count(statements, 'query', 'queries')}, and none repeated three times`),
      el('p', 'soft after', 'If the page showed only one or two rows, try one with more. The pattern grows with the number of rows.'));
    return;
  }
  const verb = avoidable === 1 ? 'was' : 'were';
  const list = el('ol', 'requests');
  bad.slice(0, SHOWN).forEach(x => list.append(requestItem(x.r, requests.length === 1 ? 'This log' : `${timed ? 'Request' : 'Page view'} ${x.at}`)));
  found.replaceChildren(
    el('p', 'big', el('b', '', `${number(avoidable)} of ${count(statements, 'query', 'queries')}`), ` ${verb} not needed`),
    el('p', 'soft', timed
      ? `In ${number(bad.length)} of ${count(requests.length, 'request')}. This assumes that up to 16 rows can be loaded at once.`
      : 'This log has no threads and times, so this is only right if it holds one page view. It assumes that up to 16 rows can be loaded at once.'),
    list);
  if (bad.length > SHOWN) found.append(el('p', 'soft', `And ${count(bad.length - SHOWN, 'more request')}.`));
}

log.value = example.trim();
log.addEventListener('input', () => { $('#log-note').hidden = true; });
$('#find').addEventListener('click', find);
$('#clear').addEventListener('click', () => {
  log.value = '';
  found.replaceChildren();
  $('#log-note').hidden = true;
  log.focus();
});
