import { Tokenizer } from '@huggingface/tokenizers';
import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import type { Judge } from './check';

/** cross-encoder/nli-deberta-v3-xsmall (Apache-2.0), quantized to 8 bits, at a fixed revision. */
export const MODEL = 'https://huggingface.co/Xenova/nli-deberta-v3-xsmall/resolve/2a4f614a701367a02d51389039afc998faeda637/';
export const FILES = { tokenizer: 'tokenizer.json', settings: 'tokenizer_config.json', weights: 'onnx/model_quantized.onnx' };
/** Where the browser keeps the files after the first download. */
export const STORE = 'backedby-nli-deberta-v3-xsmall-2a4f614';
const LONGEST = 512;

/** The order of the model's answers: contradiction, entailment, neutral. */
export function judgeWith(session: InferenceSession, tokenizer: Tokenizer, tensor: typeof Tensor): Judge {
  return async pairs => {
    const out: [number, number][] = [];
    for (const [quote, sentence] of pairs) {
      const { ids, attention_mask } = tokenizer.encode(quote, { text_pair: sentence, truncation: true, max_length: LONGEST });
      const row = (all: number[]) => new tensor('int64', BigInt64Array.from(all, BigInt), [1, all.length]);
      const { logits } = await session.run({ input_ids: row(ids), attention_mask: row(attention_mask) });
      const e = [...(logits!.data as Float32Array)].map(Math.exp);
      const sum = e[0]! + e[1]! + e[2]!;
      out.push([e[1]! / sum, e[0]! / sum]);
    }
    return out;
  };
}
