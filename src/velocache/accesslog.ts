import type { Trace } from './sim';

/** Apache and nginx: "GET /path HTTP/1.1" 200 1234 */
const COMMON = /"(\S+) (\S+)[^"]*" (\d{3}) (\d+|-)/;
/** Or simply an address and a size, with a comma or a tab between them. */
const PLAIN = /^\s*"?([^",\t]+)"?\s*[,\t]\s*(\d+)\s*$/;

export interface Read { trace: Trace; lines: number; used: number }

/** Takes what a cache could have stored: successful GET requests with a known size. */
export function reader() {
  const number = new Map<string, number>();
  const sizes: number[] = [];
  const keys: number[] = [];
  let lines = 0;
  return {
    line(text: string) {
      if (!text.trim()) {
        return;
      }
      lines++;
      const common = COMMON.exec(text);
      const plain = common ? null : PLAIN.exec(text);
      if (common ? common[1] !== 'GET' || common[3] !== '200' || common[4] === '-' : !plain) {
        return;
      }
      const address = common ? common[2]! : plain![1]!;
      const size = Math.max(1, Number(common ? common[4] : plain![2]));
      let k = number.get(address);
      if (k === undefined) {
        number.set(address, k = number.size);
        sizes.push(size);
      }
      keys.push(k);
    },
    done(): Read {
      return { trace: { key: Uint32Array.from(keys), size: Float64Array.from(sizes), objects: sizes.length }, lines, used: keys.length };
    },
  };
}
