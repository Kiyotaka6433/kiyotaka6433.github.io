/** cross-encoder/nli-deberta-v3-xsmall (Apache-2.0), quantized to 8 bits, at a fixed revision. */
export const MODEL = 'https://huggingface.co/Xenova/nli-deberta-v3-xsmall/resolve/2a4f614a701367a02d51389039afc998faeda637/';
export const FILES = { tokenizer: 'tokenizer.json', settings: 'tokenizer_config.json', weights: 'onnx/model_quantized.onnx' };
export const WEIGHTS = MODEL + FILES.weights;
/** Where the browser keeps the files after the first download. */
export const STORE = 'backedby-nli-deberta-v3-xsmall-2a4f614';
