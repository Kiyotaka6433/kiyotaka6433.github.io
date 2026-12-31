import { reader } from './accesslog';
import { generate, RULE, simulate, totals, type Run, type Traffic, type Trace } from './sim';

export type Ask =
  | { id: number; kind: 'traffic'; traffic: Traffic; share: number }
  | { id: number; kind: 'log'; log: Blob; share: number }
  | { id: number; kind: 'again'; share: number };
export interface Answer {
  id: number;
  lru: Run;
  rule: Run;
  requests: number;
  objects: number;
  once: number;
  capacity: number;
  bytes: number;
  lines?: number;
}
export type Reply = Answer | { id: number; problem: string };

/** Two million requests keep the page's memory reasonable. */
const MOST = 2_000_000;
let logged: { trace: Trace; lines: number } | null = null;

async function readLog(log: Blob) {
  const read = reader();
  const stream = log.stream().pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', taken = 0;
  for (;;) {
    const { value, done } = await stream.read();
    const parts = (rest + (value ?? '')).split('\n');
    rest = done ? '' : parts.pop()!;
    for (const line of parts) {
      if (taken++ < MOST) read.line(line);
    }
    if (done || taken >= MOST) break;
  }
  const { trace, lines, used } = read.done();
  if (used < 100) {
    throw new Error(used === 0
      ? 'I found no successful GET requests with a size in it. It should look like an nginx or Apache access log.'
      : `Only ${used} usable requests were found. At least 100 are needed for a result that means anything.`);
  }
  logged = { trace, lines };
}

self.onmessage = async ({ data }: MessageEvent<Ask>) => {
  try {
    if (data.kind === 'log') await readLog(data.log);
    const own = data.kind !== 'traffic' ? logged : null;
    const trace = data.kind === 'traffic' ? generate(data.traffic) : own!.trace;
    const { bytes, once } = totals(trace);
    const capacity = Math.max(20_000, Math.round(bytes * data.share));
    postMessage({
      id: data.id, lru: simulate(trace, capacity, null), rule: simulate(trace, capacity, RULE),
      requests: trace.key.length, objects: trace.objects, once, capacity, bytes, lines: own?.lines,
    } satisfies Answer);
  } catch (e) {
    postMessage({ id: data.id, problem: e instanceof Error ? e.message : String(e) } satisfies Reply);
  }
};
