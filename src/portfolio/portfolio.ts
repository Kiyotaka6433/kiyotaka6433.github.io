import { Field, still } from '../shared/field';

const BEFORE = 2098, AFTER = 455;                 // 20.98 and 4.55 queries per request, for 100 requests
const box = document.querySelector<HTMLElement>('#field')!;
const saved = document.querySelector<HTMLElement>('#saved')!;
const choices = document.querySelectorAll<HTMLInputElement>('input[name=queries]');
const field = new Field(box.querySelector('canvas')!, BEFORE, AFTER, innerWidth < 600 ? 300 : 250);

function show(after: boolean, animate = true) {
  field.show(after, animate);
  saved.classList.toggle('on', after);
}
choices.forEach(c => c.addEventListener('change', () => show(c.value === 'after')));

// Everything is there first, so that the difference is seen and not only read.
if (still.matches) show(true, false);
else setTimeout(() => show(document.querySelector<HTMLInputElement>('input[name=queries]:checked')!.value === 'after'), 1100);
