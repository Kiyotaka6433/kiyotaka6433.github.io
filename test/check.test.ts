import { describe, expect, it } from 'vitest';
import { check, claimsOf, figureProblem, paragraphs, resolve, sentences, subjectOf, type Judge } from '../src/backedby/check';
import { ANSWER, NOTES } from '../src/backedby/example';

const says = (rule: (quote: string, sentence: string) => [number, number]): Judge => async pairs => pairs.map(p => rule(...p));

describe('splitting', () => {
  it('keeps initials and abbreviations together', () => {
    expect(sentences('Edsger W. Dijkstra wrote it. See Fig. 3 for more, e.g. Heaps. Done here.')).toHaveLength(3);
  });
  it('leaves out headings and code, and joins wrapped lines', () => {
    expect(paragraphs('# Title\n\none\ntwo\n\n- item\n- other\n```\ncode\n```')).toEqual(['one two', 'item', 'other']);
  });
  it('skips questions and fragments', () => {
    expect(claimsOf('Is a heap a tree? Yes it is. A binary heap is a tree.').map(c => c.text)).toEqual(['A binary heap is a tree.']);
  });
});

describe('who "it" is', () => {
  it('replaces a pronoun when the sentence before has one plain subject', () => {
    expect(subjectOf("In 1956, Dijkstra's algorithm was conceived.")).toBe("Dijkstra's algorithm");
    expect(resolve('Its running time is short.', 'Merge sort')).toBe("Merge sort's running time is short.");
    expect(resolve('They are fast.', 'Merge sort')).toBeNull();
  });
  it('reads the example as the Python package does', () => {
    expect(claimsOf(ANSWER).map(c => c.readAs || c.text)).toEqual([
      "Dijkstra's algorithm was published in 1956.",
      "Dijkstra's algorithm finds the shortest paths from one vertex to every other vertex.",
      "Dijkstra's algorithm works correctly on graphs with negative edge weights.",
      'Bellman-Ford runs in O(VE) time and can handle negative weights.',
      'Merge sort is stable and runs in O(n^2) in the worst case.',
      'Merge sort usually needs linear extra memory.',
      'Merge sort was invented by John von Neumann.']);
  });
});

describe('numbers', () => {
  it('compares them by rule', () => {
    expect(figureProblem('It took 5 days.', 'It took three days.')).toBe('5 is not in the source');
    expect(figureProblem('It took 3 days and 1,000 people.', 'It took three days and 1000 people.')).toBe('');
    expect(figureProblem('It runs in O(n²).', 'It runs in O(n log n).')).toBe('the source has a different formula than O(n²)');
    expect(figureProblem('It runs in O(n²).', 'It runs in O(n^2).')).toBe('');
    expect(figureProblem('It runs in O((V+E) log V).', 'It runs in O((V + E) log V) time.')).toBe('');
  });
});

describe('verdicts', () => {
  const source = [{ name: 'notes', text: 'A heap is a tree. The heap has 7 levels.' }];
  const one = async (text: string, judge: Judge) => (await check(text, source, judge, () => {}))[0]!;
  it('shows the shortest quote that proves a sentence', async () => {
    expect(await one('A heap is a tree.', says(() => [0.97, 0]))).toMatchObject({ verdict: 'supported', quote: 'A heap is a tree.', source: 'notes' });
  });
  it('believes no model about a wrong number', async () => {
    expect(await one('The heap has 9 levels.', says(() => [0.99, 0]))).toMatchObject({ verdict: 'unsupported', note: '9 is not in the source' });
  });
  it('says so when the source says the opposite, or comes close', async () => {
    expect(await one('A heap is not a tree.', says(() => [0.01, 0.99]))).toMatchObject({ verdict: 'unsupported', against: true });
    expect(await one('A heap is nearly a tree.', says(() => [0.6, 0]))).toMatchObject({ verdict: 'partial' });
  });
  it('has nothing to say without shared words', async () => {
    expect(await one('Bananas are yellow and sweet.', says(() => [1, 0]))).toMatchObject({ verdict: 'unsupported', quote: '' });
  });
  it('never fully supports a sentence with an unclear "it"', async () => {
    expect(await one('It is a big tree heap.', says(() => [0.99, 0]))).toMatchObject({ verdict: 'partial' });
  });
  it('reports every sentence of the example', async () => {
    const seen: number[] = [];
    await check(ANSWER, [{ name: 'n', text: NOTES }], says(() => [0, 0]), (_, at) => seen.push(at));
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
