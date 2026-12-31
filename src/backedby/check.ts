/**
 * A smaller backedby for the browser. It follows the same steps as the Python package: split into sentences, say who
 * "it" is, find the closest quotes by their words, let a model judge them, and compare numbers and O(...) by rule.
 * Left out: PDFs, LaTeX, "more than" amounts, and proving a sentence in two halves.
 */

export type Judge = (pairs: [quote: string, sentence: string][]) => Promise<[entailment: number, contradiction: number][]>;
export type Verdict = 'supported' | 'partial' | 'unsupported';
export interface Checked {
  text: string;
  readAs: string;
  verdict: Verdict;
  score: number;
  quote: string;
  source: string;
  against: boolean;
  note: string;
}
export interface Source { name: string; text: string }

export const SURE = 0.9;
const CLOSE = 0.4;
const OPPOSITE = 0.95;
const QUOTES = 6;

const END = /(?<=[.!?])["')\]*_]*\s+(?=["'([*_]*[A-Z0-9$`])/g;
const NOT_AN_END = /(?:(?:^|[\s(])[A-Z][a-z]?|\b(?:et al|e\.g|i\.e|vs|cf|Fig|Eq|Sec|Dr|Mr|Mrs|Prof|approx|resp))\.$/;
const STRUCTURE = /^[ \t]*(?:#{1,6} |\||-{3,}\s*$|\*{3,}\s*$|!\[|```)/;
const ITEM = /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,3}[.)])[ \t]+/;

/** Paragraphs and list items, each as one line. */
export function paragraphs(text: string): string[] {
  const out: string[] = [];
  let open: string[] = [];
  const close = () => { if (open.length) out.push(open.join(' ').replace(/\s+/g, ' ').trim()); open = []; };
  for (const line of text.replace(/^```[\s\S]*?^```/gm, '').split(/\r?\n/)) {
    if (!line.trim() || STRUCTURE.test(line)) {
      close();
    } else {
      if (ITEM.test(line)) close();
      open.push(line.replace(ITEM, '').trim());
    }
  }
  close();
  return out;
}

export function sentences(paragraph: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of paragraph.matchAll(END)) {
    if (!NOT_AN_END.test(paragraph.slice(start, m.index))) {
      out.push(paragraph.slice(start, m.index + m[0].trimEnd().length));
      start = m.index + m[0].length;
    }
  }
  out.push(paragraph.slice(start));
  return out.map(s => s.trim()).filter(Boolean);
}

const plain = (s: string) => s
  .replace(/\[\d+(?:,\s*\d+)*\](?!\()/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__)(?=\S)(.+?)\1/g, '$2')
  .replace(/`([^`]+)`/g, '$1').replace(/\s+([.,;:!?])/g, '$1').trim();

const VERB = '(?:is|are|was|were|can|could|may|will|must|has|have|had|does|do|uses|runs(?=\\s+(?:in|on|at|with)\\b)|combines|returns|computes|finds|requires|needs|takes|works|maintains|stores|selects|builds|allows|provides|achieves|introduced|proposed|reduces|improves|detects|solves|guarantees|produces|gives|holds|defines|describes|contains|keeps|makes|became|began|won|wrote|discovered|invented|developed|founded)';
const KIND = '(?:algorithm|method|data structure|structure|technique|approach|procedure|theorem|function|model|test|system|process|tool|library|language|framework|protocol|paper|study|company|book)s?';
const IMPERSONAL = /^it\s+(?:is|was|seems)\s+(?:\w+ly\s+)?(?!\w*ed\b|able\b|due\b|up\b)\w+\s+(?:that|to|whether)\b/i;
const PRONOUN = new RegExp(`^(?:(?<name>it|they|he|she)\\b|(?<owner>its|their|his|her)(?=\\s)|(?<loose>this|these|those|that|both|neither)(?=\\s+(?:\\w+ly\\s+|also\\s+|then\\s+)?${VERB}\\b)|(?<kind>(?:this|these|the|that|such)\\s+${KIND})\\b(?!\\s+(?:of|for|that|which|by|in|with|from)\\b))`, 'i');
const SUBJECT = new RegExp(`^(?:(?:in|on|at|by|for|after|since|during|from|today|originally|unlike)\\b[^,;:()]{0,40}, )?(?<subject>[^,;:()|–—]{2,80}?)\\s+(?:\\w+ly\\s+|also\\s+|often\\s+|never\\s+|always\\s+)*${VERB}\\b`, 'i');
const NOT_PLAIN = /\b(?:and|or|but|nor|so|that|which|who|whose|what|when|where|while|if|because|although|how|why|not|no|only|than|there|here|nothing|everything|anything|one|you|we|i|each|every|some|many|most|few|all|it|they|this|these|those)\b/i;

const pronoun = (s: string) => (IMPERSONAL.test(s) ? null : PRONOUN.exec(s));

export function subjectOf(sentence: string): string | null {
  const subject = pronoun(sentence) ? undefined : SUBJECT.exec(sentence)?.groups!.subject!.trim();
  return !subject || NOT_PLAIN.test(subject) || subject.split(/\s+/).length > 6 ? null : subject;
}

/** "Its running time is ..." with "Merge sort" becomes "Merge sort's running time is ...". */
export function resolve(sentence: string, subject: string): string | null {
  const m = pronoun(sentence);
  if (!m || m.groups!.loose) {
    return null;
  }
  const word = m[0].toLowerCase(), last = subject.split(/\s+/).at(-1)!;
  const plural = last.endsWith('s') && !/(?:ss|['’]s)$/.test(last);
  if (!(plural && /^[A-Z]/.test(last))) {
    const manyWords = ['they', 'their'].includes(word) || (!!m.groups!.kind && word.endsWith('s'));
    const oneWord = ['it', 'its'].includes(word) || (!!m.groups!.kind && !word.endsWith('s'));
    if (plural ? oneWord : manyWords) return null;
  }
  return subject + (m.groups!.owner ? (plural ? "'" : "'s") : '') + sentence.slice(m[0].length);
}

export interface Claim { text: string; readAs: string; unclear: string }

export function claimsOf(text: string): Claim[] {
  const out: Claim[] = [];
  let subject: string | null = null;
  for (const paragraph of paragraphs(text)) {
    for (const raw of sentences(paragraph)) {
      const sentence = plain(raw);
      if (sentence.split(/\s+/).length < 4 || /[?:]$/.test(sentence)) continue;
      const claim: Claim = { text: sentence, readAs: '', unclear: '' };
      const m = pronoun(sentence);
      const readAs = m && subject ? resolve(sentence, subject) : null;
      if (!m) {
        subject = subjectOf(sentence);
      } else if (readAs) {
        claim.readAs = readAs;
      } else {
        claim.unclear = m.groups!.kind ? '' : sentence.split(/\s+/)[0]!;
        subject = null;
      }
      out.push(claim);
    }
  }
  return out;
}

const COMMON = new Set('a an the of in on at by for to and or is are was were be been it its this that these those with as from can has have had not no does do'.split(' '));
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ies|es|s|ed|ing)$/, '') : w);
export const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => !COMMON.has(w)).map(stem);

interface Quote { text: string; paragraph: string; source: string; words: Set<string>; vague: boolean }

function quotesOf(sources: Source[]): Quote[] {
  return sources.flatMap(({ name, text }) => paragraphs(text).flatMap(paragraph => {
    const all = sentences(paragraph).map(plain);
    return all.flatMap((_, i) => [1, 2, 3].filter(n => i + n <= all.length).map(n => {
      const quote = all.slice(i, i + n).join(' ');
      return { text: quote, paragraph, source: name, words: new Set(words(quote)), vague: !!pronoun(quote) };
    }));
  }));
}

/** The closest quotes: rare words count more, and of two that share the same words the shorter one comes first. */
function closest(claim: string, quotes: Quote[]): Quote[] {
  const wanted = [...new Set(words(claim))];
  const weight = new Map(wanted.map(w => [w, Math.log(1 + quotes.length / (1 + quotes.filter(q => q.words.has(w)).length))]));
  return quotes
    .map(q => ({ q, shared: wanted.reduce((sum, w) => sum + (q.words.has(w) ? weight.get(w)! : 0), 0) }))
    .filter(x => x.shared > 0 && !x.q.vague)
    .sort((a, b) => b.shared - a.shared || a.q.text.length - b.q.text.length)
    .slice(0, QUOTES).map(x => x.q);
}

const NUMBER_WORDS: Record<string, string> = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12' };
const formulas = (s: string) => [...s.matchAll(/\b[OΘΩ]\s*\(((?:[^()]|\([^()]*\))*)\)/g)].map(m => ({
  shown: m[0], same: m[0].toLowerCase().replace(/²/g, '^2').replace(/³/g, '^3').replace(/\*\*/g, '^').replace(/[\s*·]/g, '') }));
const numbers = (s: string) => (s.replace(/\b[OΘΩ]\s*\((?:[^()]|\([^()]*\))*\)/g, ' ').match(/(?<![\w.])\d[\d,]*(?:\.\d+)?/g) ?? [])
  .map(n => n.replace(/,/g, ''));

/** A number or formula of the sentence that its source doesn't have. */
export function figureProblem(claim: string, source: string): string {
  const has = new Set([...numbers(source), ...(source.toLowerCase().match(/[a-z]+/g) ?? []).flatMap(w => NUMBER_WORDS[w] ?? [])]);
  const theirs = new Set(formulas(source).map(f => f.same));
  const formula = formulas(claim).find(f => !theirs.has(f.same));
  if (formula) {
    return theirs.size ? `the source has a different formula than ${formula.shown}` : `${formula.shown} is not in the source`;
  }
  const number = numbers(claim).find(n => !has.has(n));
  return number === undefined ? '' : `${number} is not in the source`;
}

export async function check(text: string, sources: Source[], judge: Judge, onEach: (c: Checked, at: number, of: number) => void) {
  const quotes = quotesOf(sources);
  const claims = claimsOf(text);
  const out: Checked[] = [];
  for (const claim of claims) {
    const read = claim.readAs || claim.text;
    const near = closest(read, quotes);
    const result: Checked = { text: claim.text, readAs: claim.readAs, verdict: 'unsupported', score: 0, quote: '', source: '', against: false, note: '' };
    if (near.length === 0) {
      result.note = 'nothing in the source shares its words';
    } else {
      const scores = await judge(near.map(q => [q.text, read]));
      const judged = near.map((q, i) => ({ q, yes: scores[i]![0], no: scores[i]![1], problem: figureProblem(read, q.paragraph) }));
      const short = (a: { q: Quote }, b: { q: Quote }) => a.q.text.length - b.q.text.length;
      const proof = judged.filter(j => j.yes >= SURE && !j.problem).sort(short)[0];
      const opposite = judged.filter(j => j.no >= OPPOSITE).sort(short)[0];
      const best = proof ?? judged.reduce((a, b) => (b.yes > a.yes ? b : a));
      const shown = !proof && opposite && best.yes < CLOSE ? opposite : best;
      Object.assign(result, { score: best.yes, quote: shown.q.text, source: shown.q.source, note: proof ? '' : best.problem || judged[0]!.problem });
      if (proof) {
        result.verdict = claim.unclear ? 'partial' : 'supported';
        if (claim.unclear) result.note = `the text does not say what “${claim.unclear}” is`;
      } else if (best.yes >= CLOSE && !best.problem) {
        result.verdict = 'partial';
      } else if (shown === opposite) {
        result.against = true;
      }
    }
    out.push(result);
    onEach(result, out.length, claims.length);
  }
  return out;
}
