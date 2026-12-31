/** Small things that more than one page needs. */
export const $ = <T extends Element = HTMLElement>(selector: string, within: ParentNode = document) => within.querySelector<T>(selector)!;

type Child = Node | string | null | false | undefined;
/** An element with its text set as text, never as HTML: pasted logs and files end up in it. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c): c is Node | string => typeof c === 'string' || c instanceof Node));
  return node;
}

export const number = (n: number) => n.toLocaleString('en');
export const count = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
export const percent = (part: number) => `${(100 * part).toFixed(1)}%`;

document.querySelectorAll<HTMLElement>('.code').forEach(box => {
  const button = $<HTMLButtonElement>('button', box);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('code', box).textContent!);
      button.textContent = 'Copied';
    } catch {
      getSelection()!.selectAllChildren($('code', box));
      button.textContent = 'Selected';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 1600);
  });
});
