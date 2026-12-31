import { $, count, el, number, percent } from '../shared/page';
import { chart } from './chart';
import type { Answer, Ask, Reply } from './worker';

const REQUESTS = 300_000;
const SHARES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1];
/** Traffic that comes back, how strongly it prefers a few files, and where the two sliders start. */
const KINDS = {
  images: { catalogue: 60_000, skew: 0.8, once: 40, share: 2 },
  shop: { catalogue: 12_000, skew: 0.9, once: 5, share: 3 },
  fits: { catalogue: 12_000, skew: 0.9, once: 0, share: 9 },
};

type Request = Ask extends infer A ? (A extends Ask ? Omit<A, 'id'> : never) : never;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const once = $<HTMLInputElement>('#once'), share = $<HTMLInputElement>('#share');
const problem = $('#problem'), choose = $<HTMLButtonElement>('#choose'), file = $<HTMLInputElement>('#file'), drop = $('#drop');
let own = false, latest = 0, waiting = 0;

const kind = () => KINDS[$<HTMLInputElement>('input[name=kind]:checked').value as keyof typeof KINDS];
const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`);

function ask(request: Request) {
  $('#result').setAttribute('aria-busy', 'true');
  worker.postMessage({ ...request, id: ++latest });
}
function labels() {
  $('#once-now').textContent = `${once.value}%`;
  $('#share-now').textContent = `${Math.round(SHARES[+share.value]! * 100)}%`;
  once.setAttribute('aria-valuetext', `${once.value}%`);
  share.setAttribute('aria-valuetext', $('#share-now').textContent!);
}
function run() {
  labels();
  const at = SHARES[+share.value]!;
  ask(own
    ? { kind: 'again', share: at }
    : { kind: 'traffic', share: at, traffic: { requests: REQUESTS, catalogue: kind().catalogue, skew: kind().skew, oneOffs: +once.value / 100 } });
}
function soon() {
  labels();
  clearTimeout(waiting);
  waiting = window.setTimeout(run, 120);
}

function headline(a: Answer): (string | Node)[] {
  const lru = a.lru.hits / a.lru.requests, rule = a.rule.hits / a.rule.requests;
  const points = 100 * (rule - lru);
  if (Math.abs(points) < 0.5) return ['Here it makes ', el('b', '', 'no real difference')];
  if (points < 0) return ['Here choosing is ', el('b', '', 'worse'), `: ${percent(rule)} from the cache instead of ${percent(lru)}`];
  return ['Choosing answers ', el('b', '', percent(rule)), ` from the cache, storing everything ${percent(lru)}`];
}

function table(a: Answer) {
  const row = (name: string, r: Answer['lru']) => el('tr', '', el('th', '', name), el('td', '', percent(r.hits / r.requests)), el('td', '', number(r.writes)), el('td', '', number(r.evictions)));
  const body = el('tbody', '', row('Store everything (LRU)', a.lru), row('Choose (VeloCache’s rule)', a.rule));
  body.querySelectorAll('th').forEach(th => { th.scope = 'row'; });
  const head = el('tr', '', el('th', '', 'Method'), el('th', '', 'From the cache'), el('th', '', 'Writes'), el('th', '', 'Pushed out'));
  head.querySelectorAll('th').forEach(th => { th.scope = 'col'; });
  return el('table', '', el('caption', 'unseen', 'The last four fifths of the requests'), el('thead', '', head), body);
}

function show(a: Answer) {
  const fewer = 1 - a.rule.writes / Math.max(1, a.lru.writes);
  $('#result').replaceChildren(
    el('p', 'big', ...headline(a)),
    el('p', 'soft after', [
      own ? `Your log: ${count(a.requests, 'usable request')} for ${count(a.objects, 'file')}${a.lines && a.lines > a.requests ? `, from ${count(a.lines, 'line')}` : ''}. ` : '',
      `The cache holds ${size(a.capacity)}. ${percent(a.once / a.objects)} of the files were asked for only once.`,
      fewer > 0.005 ? ` Choosing also writes ${fewer > 0.99 ? 'over 99' : Math.round(100 * fewer)}% less often.` : '',
    ].join('')));
  chart($('#chart'), a);
  $('#numbers').replaceChildren(table(a));
}

worker.onmessage = ({ data }: MessageEvent<Reply>) => {
  if (data.id !== latest) return;
  $('#result').removeAttribute('aria-busy');
  choose.disabled = false;
  choose.textContent = 'Choose a log file';
  if ('problem' in data) {
    problem.textContent = data.problem;
    problem.hidden = false;
    own = false;
  } else {
    show(data);
    if (own && reading) $('#compare').scrollIntoView({ block: 'start' });
  }
  reading = false;
  $('#kinds').hidden = own;
  once.closest('label')!.hidden = own;
  $('#compare').textContent = own ? 'Two caches, your own traffic' : 'Two caches, the same 300,000 requests';
  $('#back').hidden = !own;
};
worker.onerror = () => {
  $('#result').replaceChildren(el('p', '', 'The simulation could not start in this browser.'));
};

let reading = false;
function read(log: File | undefined) {
  if (!log) return;
  problem.hidden = true;
  if (/\.(gz|zip|bz2|xz|zst)$/i.test(log.name)) {
    problem.textContent = 'This file is compressed. Unpack it first and choose the text file inside.';
    problem.hidden = false;
    return;
  }
  own = reading = true;
  choose.disabled = true;
  choose.textContent = 'Reading';
  ask({ kind: 'log', log, share: SHARES[+share.value]! });
}

document.querySelectorAll<HTMLInputElement>('input[name=kind]').forEach(input => input.addEventListener('change', () => {
  once.value = String(kind().once);
  share.value = String(kind().share);
  run();
}));
once.addEventListener('input', soon);
share.addEventListener('input', soon);
choose.addEventListener('click', () => file.click());
file.addEventListener('change', () => { read(file.files?.[0]); file.value = ''; });
for (const name of ['dragenter', 'dragover'] as const) drop.addEventListener(name, e => { e.preventDefault(); drop.classList.add('over'); });
for (const name of ['dragleave', 'drop'] as const) drop.addEventListener(name, () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); read(e.dataTransfer?.files[0]); });
$('#back').addEventListener('click', () => { own = false; run(); });

// A browser may keep the choices of the last visit after a reload.
once.value = String(kind().once);
share.value = String(kind().share);
run();
