import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/wasm';
import engine from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { check, type Checked, type Judge } from './check';
import { FILES, judgeWith, MODEL } from './model';

export interface Ask { id: number; text: string; source: string }
export type Reply =
  | { id: number; kind: 'loading'; bytes: number }
  | { id: number; kind: 'starting' }
  | { id: number; kind: 'checked'; checked: Checked; at: number; of: number }
  | { id: number; kind: 'done'; sentences: number }
  | { id: number; kind: 'problem'; problem: string };

const STORE = 'backedby-nli-deberta-v3-xsmall-2a4f614';
let judge: Promise<Judge> | undefined;

/** Reads a file once; later visits take it from the browser's own storage. */
async function read(file: string, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const store = await caches.open(STORE).catch(() => undefined);      // private windows may refuse
  const kept = await store?.match(MODEL + file);
  const response = kept ?? await fetch(MODEL + file);
  if (!response.ok) throw new Error(`The model’s server answered ${response.status}.`);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  for (const reader = response.body!.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    length += value.length;
    if (!kept) onBytes(value.length);
  }
  const all = new Uint8Array(length);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  if (!kept) await store?.put(MODEL + file, new Response(all)).catch(() => undefined);
  return all;
}

async function load(id: number): Promise<Judge> {
  let bytes = 0;
  const onBytes = (n: number) => postMessage({ id, kind: 'loading', bytes: bytes += n } satisfies Reply);
  const [weights, tokenizer, settings] = await Promise.all([FILES.weights, FILES.tokenizer, FILES.settings].map(f => read(f, onBytes)));
  postMessage({ id, kind: 'starting' } satisfies Reply);
  ort.env.wasm.numThreads = 1;                                          // more need headers that GitHub Pages can't send
  ort.env.wasm.wasmPaths = { wasm: new URL(engine, location.origin).href };
  const json = (b: Uint8Array) => JSON.parse(new TextDecoder().decode(b)) as object;
  return judgeWith(await ort.InferenceSession.create(weights!), new Tokenizer(json(tokenizer!), json(settings!)), ort.Tensor);
}

self.onmessage = async ({ data: { id, text, source } }: MessageEvent<Ask>) => {
  try {
    judge ??= load(id);
    judge.catch(() => { judge = undefined; });
    const all = await check(text, [{ name: 'your source', text: source }], await judge,
      (checked, at, of) => postMessage({ id, kind: 'checked', checked, at, of } satisfies Reply));
    postMessage({ id, kind: 'done', sentences: all.length } satisfies Reply);
  } catch (e) {
    const problem = e instanceof TypeError ? 'The model could not be downloaded. Check your connection and try again.' : e instanceof Error ? e.message : String(e);
    postMessage({ id, kind: 'problem', problem } satisfies Reply);
  }
};
