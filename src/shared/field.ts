/**
 * A field of lines, one for each query (or write). Those that were not needed fall away, and the others move together.
 * Which lines stay is spread evenly: the measurement says how many there were, not which.
 */
export const still = matchMedia('(prefers-reduced-motion: reduce)');

const UNNEEDED = '#93b4d1';
const NEEDED = '#dfe4e9';
const FALL = 700, MOVE = 800, SPREAD = 500;
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

export class Field {
  private frame = 0;
  /** 0: everything is there. 1: only what is needed is left. */
  private at = 0;
  private kept: number[] = [];
  private width = 0;
  private height = 0;

  constructor(private canvas: HTMLCanvasElement, private total: number, keep: number, private tallest = 250) {
    this.set(total, keep);
    new ResizeObserver(() => this.size()).observe(canvas.parentElement!);
  }

  set(total: number, keep: number) {
    this.total = total;
    // Place of each line among those that stay, or -1.
    this.kept = Array.from({ length: total }, (_, i) => {
      const before = Math.floor((i * keep) / total);
      return Math.floor(((i + 1) * keep) / total) > before ? before : -1;
    });
    this.size();
  }

  private get grid() {
    const step = this.width < 600 ? 4 : 5;
    const columns = Math.max(1, Math.floor((this.width + 2) / step));
    const rows = Math.ceil(this.total / columns);
    const row = Math.min(28, Math.max(9, this.tallest / rows));
    return { step, columns, rows, row, line: row - Math.max(3, row * 0.22) };
  }

  private size() {
    this.width = this.canvas.parentElement!.clientWidth;
    const { rows, row } = this.grid;
    this.height = Math.ceil(rows * row);
    const scale = Math.min(3, devicePixelRatio || 1);
    this.canvas.width = this.width * scale;
    this.canvas.height = this.height * scale;
    this.canvas.style.height = `${this.height}px`;
    this.canvas.getContext('2d')!.scale(scale, scale);
    this.draw();
  }

  /** Where the lines that stay end, in pixels from the top, for the text that appears below them. */
  get rest() {
    const { columns, row } = this.grid;
    return Math.ceil(this.kept.filter(k => k >= 0).length / columns) * row;
  }

  private draw() {
    const g = this.canvas.getContext('2d')!;
    const { step, columns, row, line } = this.grid;
    const time = this.at * (SPREAD + FALL + MOVE);
    g.clearRect(0, 0, this.width, this.height);
    for (let i = 0; i < this.total; i++) {
      const x = (i % columns) * step, y = Math.floor(i / columns) * row;
      const place = this.kept[i]!;
      if (place < 0) {
        const gone = clamp((time - ((i % columns) / columns) * SPREAD) / FALL);
        if (gone < 1) {
          g.globalAlpha = 1 - gone;
          g.fillStyle = UNNEEDED;
          g.fillRect(x, y + line * ease(gone), 2, line * (1 - ease(gone)));
        }
      } else {
        const moved = ease(clamp((time - SPREAD - FALL * 0.6) / MOVE));
        const toX = (place % columns) * step, toY = Math.floor(place / columns) * row;
        g.globalAlpha = 1;
        g.fillStyle = NEEDED;
        g.fillRect(x + (toX - x) * moved, y + (toY - y) * moved, 2, line);
      }
    }
    g.globalAlpha = 1;
  }

  show(onlyNeeded: boolean, animate = true) {
    cancelAnimationFrame(this.frame);
    const from = this.at, to = onlyNeeded ? 1 : 0;
    if (!animate || still.matches || from === to) {
      this.at = to;
      this.draw();
      return;
    }
    const length = (SPREAD + FALL + MOVE) * (onlyNeeded ? 1 : 0.45) * Math.abs(to - from);
    let began = 0;
    const next = (now: number) => {
      began ||= now;
      const part = clamp((now - began) / length);
      this.at = from + (to - from) * part;
      this.draw();
      if (part < 1) this.frame = requestAnimationFrame(next);
    };
    this.frame = requestAnimationFrame(next);
  }
}
