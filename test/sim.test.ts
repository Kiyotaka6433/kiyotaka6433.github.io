import { describe, expect, it } from 'vitest';
import { reader } from '../src/velocache/accesslog';
import { generate, redisBytes, RULE, simulate, totals, type Trace } from '../src/velocache/sim';
import java from './java-simulator.json';

const small = (keys: number[], sizes: number[]): Trace => ({ key: Uint32Array.from(keys), size: Float64Array.from(sizes), objects: sizes.length });

describe('by hand', () => {
  it('charges what Redis charges', () => {
    // 60 + 8 = 68 bytes, next size class 80, plus 145. The Java class documents "about 225".
    expect(redisBytes(60)).toBe(225);
    expect(redisBytes(1)).toBe(145 + 16);
    expect(redisBytes(3000)).toBe(145 + 3072);
  });
  it('evicts the object that was used longest ago', () => {
    const room = 2 * redisBytes(100);
    const r = simulate(small([0, 1, 0, 2, 1, 0], [100, 100, 100]), room, null);
    // 0 and 1 stored, 0 hit, 2 evicts 1, 1 evicts 0, 0 evicts 2: one hit in all, in the third request
    expect(r.curve.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect([r.hits, r.writes, r.evictions]).toEqual([1, 4, 3]);
  });
  it('counts one-time objects', () => {
    expect(totals(small([0, 1, 1, 2, 2, 2, 3], [10, 10, 10, 10]))).toEqual({ bytes: 40, once: 2, mean: 10 });
  });
});

describe('against the Java simulator, on the same generated traffic', () => {
  for (const c of java) {
    it(`${c.name}: LRU ${c.lru}, rule ${c.rule}`, () => {
      const trace = generate(c.traffic);
      expect(trace.objects).toBe(c.objects);
      const lru = simulate(trace, c.capacity, null);
      const rule = simulate(trace, c.capacity, RULE);
      expect(lru.hits / lru.requests).toBeCloseTo(c.lru, 4);
      expect(Math.abs(rule.hits / rule.requests - c.rule)).toBeLessThan(0.002);
    });
  }
});

describe('access logs', () => {
  const read = (...lines: string[]) => { const r = reader(); lines.forEach(l => r.line(l)); return r.done(); };
  it('reads nginx and Apache lines, and leaves out what no cache would store', () => {
    const { trace, lines, used } = read(
      '1.2.3.4 - - [31/Dec/2026:10:00:00 +0530] "GET /a.png HTTP/1.1" 200 1234 "-" "Mozilla/5.0"',
      '1.2.3.4 - - [31/Dec/2026:10:00:01 +0530] "GET /a.png HTTP/1.1" 200 1234',
      '1.2.3.4 - - [31/Dec/2026:10:00:02 +0530] "POST /form HTTP/1.1" 200 99',
      '1.2.3.4 - - [31/Dec/2026:10:00:02 +0530] "GET /missing HTTP/1.1" 404 99',
      '1.2.3.4 - - [31/Dec/2026:10:00:02 +0530] "GET /old HTTP/1.1" 304 -', '');
    expect([lines, used, [...trace.key], [...trace.size]]).toEqual([5, 2, [0, 0], [1234]]);
  });
  it('reads "address,size"', () => {
    expect([...read('/a,10', '/b\t20', '/a,10', 'path,bytes').trace.size]).toEqual([10, 20]);
  });
});
