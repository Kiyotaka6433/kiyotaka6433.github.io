import { $, el } from '../shared/page';
import type { Checked } from './check';

const label = (c: Checked) => (c.verdict === 'supported' ? 'Backed' : c.verdict === 'partial' ? 'Not sure' : c.against ? 'Says otherwise' : 'Not backed');

function why(c: Checked): HTMLElement {
  const says = c.verdict === 'supported' ? 'The source backs this sentence'
    : c.verdict === 'partial' ? 'The source is close, but this isn’t proof'
    : c.against ? 'The source says otherwise'
    : c.quote ? 'No proof found. The closest quote:' : 'No proof found';
  return el('div', '',
    el('h3', '', says),
    c.quote && el('blockquote', '', c.quote),
    c.source && c.quote && el('p', 'soft small', c.source),
    c.note && el('p', '', c.note[0]!.toUpperCase() + c.note.slice(1) + '.'),
    c.readAs && el('p', 'soft', `Read as: “${c.readAs}”`));
}

/** The sentences as buttons on one side, the reason for the chosen one on the other. */
export function results(box: HTMLElement) {
  const list = el('ol', 'sentences');
  const reason = el('div', 'why');
  reason.setAttribute('aria-live', 'polite');
  box.replaceChildren(list, reason);
  const choose = (button: HTMLButtonElement, c: Checked) => {
    list.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    reason.replaceChildren(why(c));
  };
  let chosen = false;
  return {
    add(c: Checked) {
      const button = el('button', '', el('span', 'mark', label(c)), el('span', '', c.text));
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        chosen = true;
        choose(button, c);
        if (matchMedia('(max-width: 800px)').matches) reason.scrollIntoView({ block: 'nearest' });
      });
      list.append(el('li', c.verdict === 'unsupported' ? 'bad' : '', button));
      if (list.children.length === 1) choose(button, c);
    },
    /** The first sentence with a problem says more than the first sentence. */
    finish(prefer: (c: HTMLElement) => boolean) {
      if (chosen) return;
      const item = [...list.children].find(x => prefer(x as HTMLElement));
      if (item) $<HTMLButtonElement>('button', item).click();
      chosen = false;
    },
  };
}
