export type Kind = 'LAZY_ASSOCIATION' | 'EAGER_ASSOCIATION' | 'SAME_QUERY' | 'QUERY_PER_VALUE' | 'REPEATED_SQL';

export interface Finding {
  kind: Kind;
  repositoryMethod: string;
  calledFrom: string;
  endpoint: string;
  association: string | null;
  calls: number;
  affectedCalls: number;
  extraQueries: number;
  avoidableQueries: number;
  suggestion: string;
}

/** What one request did with these changes switched on. */
export interface Attempt {
  changes: string[];
  queries: number | null;
  best: boolean;
  rejected: string | null;
}

/** One request, replayed as it is and with each fix. */
export interface Proof {
  endpoint: string;
  queries: number | null;
  attempts: Attempt[];
  notTried: string[];
  careful: string[];
  responseVaries: boolean;
  problem: string | null;
}

export interface Report {
  /** Its base package. Applications on one address share this page's storage. */
  application: string;
  mode: string;
  /** Milliseconds; a new value means that the application was restarted. */
  startedAt: number;
  findings: Finding[];
  /** What ran at all, with or without a finding. */
  seen: { endpoint: string; calledFrom: string; times: number }[];
  /** Missing in reports saved by a page of version 0.3. */
  proofs?: Proof[];
}

export const proofFor = (report: Report, f: Finding) => report.proofs?.find(p => p.endpoint === f.endpoint);

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function verdictOf(attempt: Attempt, proof: Proof): string {
  if (attempt.rejected !== null) {
    return upperFirst(attempt.rejected);
  }
  return proof.responseVaries ? 'Response not compared' : 'Same response';
}

export interface Group {
  endpoint: string;
  avoidable: number;
  findings: Finding[];
}

export const withoutLine = (calledFrom: string) => calledFrom.replace(/:-?\d+$/, '');

/** The same problem in two runs. Its line may have moved in between. */
export const keyOf = (f: Finding) =>
  [f.association ?? 'repeated', f.repositoryMethod, withoutLine(f.calledFrom), f.endpoint].join('|');

/** One finding of one run: two loops in the same method differ only in their line. */
export const idOf = (f: Finding) => `${keyOf(f)}|${f.calledFrom}`;

export const perCall = (f: Finding) => f.extraQueries / f.affectedCalls;

export function byEndpoint(findings: Finding[]): Group[] {
  const groups = new Map<string, Group>();
  for (const f of findings) {
    const group = groups.get(f.endpoint) ?? { endpoint: f.endpoint, avoidable: 0, findings: [] };
    group.avoidable += f.avoidableQueries;
    group.findings.push(f);
    groups.set(f.endpoint, group);
  }
  return [...groups.values()].sort((a, b) => b.avoidable - a.avoidable);
}

export interface Fix {
  code: string | null;
  text: string;
}

/** Splits the starter's advice into what to type and where it goes. */
export function fixOf(suggestion: string): Fix {
  const graph = /^(@EntityGraph\(.*?\)) on (.*)$/.exec(suggestion);
  if (graph) {
    return { code: graph[1]!, text: `Add this to ${graph[2]}` };
  }
  const batch = /^set (\S+default_batch_fetch_size)\s*(.*)$/.exec(suggestion);
  if (batch) {
    return { code: `${batch[1]}=16`, text: `Add this setting ${batch[2]}`.trim() };
  }
  if (/^spring\.\S+=\S+$/.test(suggestion)) {
    return { code: suggestion, text: 'Add this setting' };
  }
  return { code: null, text: upperFirst(suggestion) };
}
