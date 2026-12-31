import { $, count, number } from '../shared/page';
import { ANSWER, NOTES } from './example';
import recorded from './recorded.json';
import type { Checked } from './check';
import { results } from './view';
import type { Ask, Reply } from './worker';

const example = results($('#recorded'));
(recorded as Checked[]).forEach(example.add);
example.finish(x => x.textContent!.startsWith('Says otherwise') && x.textContent!.includes('negative'));

/** Weights and tokenizer, as downloaded. */
const BYTES = 87_246_587 + 8_656_551 + 384;
const text = $<HTMLTextAreaElement>('#text'), source = $<HTMLTextAreaElement>('#source');
const button = $<HTMLButtonElement>('#check'), state = $('#state'), bar = $<HTMLProgressElement>('#progress'), box = $('#own-result');
text.value = ANSWER;
source.value = NOTES;

// The name of the store is repeated here because model.ts would bring the tokenizer into the page.
globalThis.caches?.has('backedby-nli-deberta-v3-xsmall-2a4f614').then(kept => { if (kept && !button.disabled) button.textContent = 'Check'; }, () => undefined);

let worker: Worker | undefined;
let latest = 0;
let shown: ReturnType<typeof results> | undefined;

function finish(message: string) {
  button.disabled = false;
  button.textContent = 'Check again';
  bar.hidden = true;
  state.textContent = message;
}

function onReply({ data }: MessageEvent<Reply>) {
  if (data.id !== latest) return;
  switch (data.kind) {
    case 'loading':
      bar.hidden = false;
      bar.value = Math.min(1, data.bytes / BYTES);
      state.textContent = `Downloading: ${number(Math.round(data.bytes / 1e6))} of ${number(Math.round(BYTES / 1e6))} MB`;
      break;
    case 'starting':
      bar.hidden = true;
      state.textContent = 'Starting the model';
      break;
    case 'checked':
      if (data.at === 1) {
        box.hidden = false;
        shown = results(box);
      }
      shown!.add(data.checked);
      state.textContent = `Checked ${data.at} of ${count(data.of, 'sentence')}`;
      break;
    case 'done':
      shown?.finish(x => x.classList.contains('bad'));
      finish(data.sentences ? `Checked ${count(data.sentences, 'sentence')}` : 'I found no full sentence to check. A sentence needs at least four words.');
      break;
    case 'problem':
      finish(data.problem);
  }
}

button.addEventListener('click', () => {
  if (!text.value.trim() || !source.value.trim()) {
    state.textContent = text.value.trim() ? 'Add the source to check against.' : 'Add a text to check.';
    (text.value.trim() ? source : text).focus();
    return;
  }
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = onReply;
    worker.onerror = () => { worker = undefined; finish('The model could not start in this browser.'); };
  }
  button.disabled = true;
  button.textContent = 'Checking';
  state.textContent = 'Loading the model';
  box.hidden = true;
  worker.postMessage({ id: ++latest, text: text.value, source: source.value } satisfies Ask);
});
