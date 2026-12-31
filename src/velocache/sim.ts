/**
 * VeloCache's frequency rule against plain LRU, as in the Java simulator (LruSimulator, FrequencySketch, RedisMemory).
 * One difference: requests are counted exactly here, and with an approximate sketch there.
 */

export interface Trace {
  /** Object numbers, 0 to objects - 1. */
  key: Uint32Array;
  /** Bytes of each object, by its number. */
  size: Float64Array;
  objects: number;
}
export interface Run {
  hits: number;
  writes: number;
  evictions: number;
  /** Requests that were measured, after the warm-up. */
  requests: number;
  /** Hit ratio of each of POINTS equal parts of the whole trace, warm-up included. */
  curve: number[];
}
export interface Rule { threshold: number; alpha: number }

export const RULE: Rule = { threshold: 1.5, alpha: 1 };
export const WARMUP = 0.2;
export const POINTS = 60;

/** What an object costs in Redis: 145 bytes of bookkeeping, and the value rounded up to a size class. */
export function redisBytes(size: number): number {
  const n = size + 8;
  if (n <= 16) {
    return 145 + (n <= 8 ? 8 : 16);
  }
  const spacing = Math.max(16, 2 ** (Math.floor(Math.log2(n - 1)) - 2));
  return 145 + Math.ceil(n / spacing) * spacing;
}

export function totals(trace: Trace) {
  let bytes = 0;
  for (let i = 0; i < trace.objects; i++) {
    bytes += trace.size[i]!;
  }
  const seen = new Uint8Array(trace.objects);
  let once = trace.objects;
  for (const k of trace.key) {
    if (seen[k] === 1) {
      once--;
    }
    if (seen[k]! < 2) {
      seen[k]!++;
    }
  }
  return { bytes, once, mean: Math.floor(bytes / trace.objects) };
}

/** `rule` null stores every miss, which is what Redis with LRU does behind most applications. */
export function simulate(trace: Trace, capacity: number, rule: Rule | null): Run {
  const { key, size, objects } = trace;
  const mean = totals(trace).mean;
  const halveEvery = Math.max(100_000, Math.min(2 ** 24, Math.max(1024, Math.floor(capacity / Math.max(1, mean)))) * 16);
  const cost = Float64Array.from({ length: objects }, (_, i) => redisBytes(size[i]!));
  const weight = rule ? Float64Array.from({ length: objects }, (_, i) => (mean / size[i]!) ** rule.alpha) : null;
  const count = new Uint8Array(objects);
  const before = new Int32Array(objects).fill(-1);
  const after = new Int32Array(objects).fill(-1);
  const stored = new Uint8Array(objects);
  let newest = -1, oldest = -1, used = 0, counted = 0;
  const unlink = (k: number) => {
    const b = before[k]!, a = after[k]!;
    if (b >= 0) after[b] = a; else newest = a;
    if (a >= 0) before[a] = b; else oldest = b;
  };
  const toFront = (k: number) => {
    before[k] = -1;
    after[k] = newest;
    if (newest >= 0) before[newest] = k; else oldest = k;
    newest = k;
  };

  const warmup = Math.floor(key.length * WARMUP);
  const run: Run = { hits: 0, writes: 0, evictions: 0, requests: key.length - warmup, curve: [] };
  const part = key.length / POINTS;
  let partHits = 0, partStart = 0;
  for (let n = 0; n < key.length; n++) {
    const k = key[n]!;
    const measured = n >= warmup ? 1 : 0;
    const asked = count[k]!;                       // before this request
    if (rule) {
      if (asked < 15) count[k] = asked + 1;
      if (++counted >= halveEvery) {
        for (let i = 0; i < objects; i++) count[i] = count[i]! >> 1;
        counted = 0;
      }
    }
    if (stored[k]) {
      unlink(k);
      toFront(k);
      run.hits += measured;
      partHits++;
    } else if (cost[k]! <= capacity && (!rule || asked * weight![k]! >= rule.threshold)) {
      stored[k] = 1;
      toFront(k);
      used += cost[k]!;
      run.writes += measured;
      while (used > capacity) {
        const victim = oldest;
        unlink(victim);
        stored[victim] = 0;
        used -= cost[victim]!;
        run.evictions += measured;
      }
    }
    if (n + 1 >= Math.round((run.curve.length + 1) * part)) {
      run.curve.push(partHits / (n + 1 - partStart));
      partHits = 0;
      partStart = n + 1;
    }
  }
  return run;
}

function random(seed: number) {                     // mulberry32: the same settings always give the same traffic
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Traffic { requests: number; catalogue: number; skew: number; oneOffs: number }

/** Objects that come back, some far more often than others, mixed with objects that are asked for once. */
export function generate({ requests, catalogue, skew, oneOffs }: Traffic): Trace {
  const next = random(42);
  const upTo = new Float64Array(catalogue);
  let sum = 0;
  for (let i = 0; i < catalogue; i++) {
    upTo[i] = sum += 1 / (i + 1) ** skew;
  }
  const number = new Map<number, number>();
  const key = new Uint32Array(requests);
  let fresh = catalogue;
  for (let n = 0; n < requests; n++) {
    let id: number;
    if (next() < oneOffs) {
      id = fresh++;
    } else {
      const x = next() * sum;
      let lo = 0, hi = catalogue - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (upTo[mid]! < x) lo = mid + 1; else hi = mid;
      }
      id = lo;
    }
    let k = number.get(id);
    if (k === undefined) {
      number.set(id, k = number.size);
    }
    key[n] = k;
  }
  // Sizes as on many sites: most files are small, a few are large.
  const size = Float64Array.from({ length: number.size }, () => {
    const normal = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
    return Math.min(1_048_576, Math.max(64, Math.round(1800 * Math.exp(1.1 * normal))));
  });
  return { key, size, objects: number.size };
}
