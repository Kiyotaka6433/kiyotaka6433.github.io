/** Finds N+1 patterns in the SQL that Hibernate logs. Everything it knows comes from the log itself. */

export interface Statement { sql: string; shape: string; thread: string; time: number | null }
export interface Repeat {
  shape: string;
  times: number;
  /** One query, but asked again and again. Otherwise the same query, once per value. */
  identical: boolean;
  table: string;
  column: string | null;
  avoidable: number;
}
export interface Request { thread: string; time: number | null; statements: Statement[]; repeats: Repeat[] }
/** `timed`: the log has threads and times, so requests could be told apart. */
export interface Result { requests: Request[]; statements: number; avoidable: number; timed: boolean }

/** As many ids as Hibernate loads at once with default_batch_fetch_size=16. */
const BATCH = 16;
/** A thread that was quiet for this long is probably serving another request. */
const PAUSE = 400;
const LEAST = 3;
/** Without threads and times: how many other queries may stand between two of the same burst. */
const APART = 4;

const SQL = /^(?:select|insert|update|delete|with|merge|call)\b/i;
const MARKED = /(?:\bHibernate:|org\.hibernate\.SQL\s*:?|o\.h\.SQL\s*:?|\bSQL\s+:)\s*(.*)$/;
/** The start of any other log line: a date, a time or a level. */
const OTHER = /^\s*(?:\d{4}-\d\d-\d\d|\d\d:\d\d:\d\d|\[|(?:TRACE|DEBUG|INFO|WARN|ERROR)\b)/;

/** The last of them: Spring Boot writes the application's name in brackets before the thread. */
const threadOf = (head: string) => [...head.matchAll(/\[\s*([^\]]*(?:exec|http|nio|thread|task|worker|main|virtual)[^\]]*)\]/gi)].at(-1)?.[1]?.trim() ?? '';

function timeOf(head: string): number | null {
  const m = /(\d\d):(\d\d):(\d\d)[.,](\d{1,3})/.exec(head);
  return m ? ((+m[1]! * 60 + +m[2]!) * 60 + +m[3]!) * 1000 + +m[4]!.padEnd(3, '0') : null;
}

/** The query without its values, so that "id=1" and "id=2" are the same. */
export function shapeOf(sql: string): string {
  return sql
    .replace(/\/\*.*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, '?')
    .replace(/(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])/g, '?')
    .replace(/\(\s*\?(?:\s*,\s*\?)+\s*\)/g, '(?, …)')
    .replace(/\s+/g, ' ').replace(/;\s*$/, '').trim();
}

export function parse(log: string): Statement[] {
  const out: Statement[] = [];
  let open: { lines: string[]; head: string } | null = null;
  const close = () => {
    const sql = open?.lines.join(' ').replace(/\s+/g, ' ').trim() ?? '';
    if (open && SQL.test(sql)) {
      out.push({ sql, shape: shapeOf(sql), thread: threadOf(open.head), time: timeOf(open.head) });
    }
    open = null;
  };
  for (const line of log.split(/\r?\n/)) {
    const marked = MARKED.exec(line);
    if (marked) {
      close();
      open = { lines: [marked[1]!], head: line.slice(0, marked.index) };
    } else if (!line.trim() || OTHER.test(line)) {
      close();
    } else if (SQL.test(line)) {          // plain statements, one per line
      close();
      open = { lines: [line], head: '' };
    } else if (open) {                    // hibernate.format_sql=true breaks one query over many lines
      (open as { lines: string[] }).lines.push(line);
    }
  }
  close();
  return out;
}

function repeatOf(shape: string, statements: Statement[]): Repeat {
  // A "?" hides the value, so only a query without one is known to be the same each time.
  const identical = !shape.includes('?') || (!statements[0]!.sql.includes('?') && new Set(statements.map(s => s.sql)).size === 1);
  const where = /\bwhere\b(.*)$/i.exec(shape)?.[1] ?? '';
  const times = statements.length;
  return {
    shape, times, identical,
    table: /\bfrom\s+["`]?([\w.]+)/i.exec(shape)?.[1] ?? 'a table',
    column: /(?:\w+\.)?["`]?(\w+)["`]?\s*(?:=\s*\?|in\s*\(\?)/i.exec(where)?.[1] ?? null,
    avoidable: times - (identical ? 1 : Math.ceil(times / BATCH)),
  };
}

const isRead = (s: Statement) => /^(?:select|with)\b/i.test(s.sql);

function repeatsOf(statements: Statement[], known: boolean): Repeat[] {
  const groups = new Map<string, { at: number; statement: Statement }[][]>();
  statements.forEach((statement, at) => {
    if (!isRead(statement)) {
      return;
    }
    const bursts = groups.get(statement.shape) ?? [];
    const last = bursts.at(-1);
    if (last && (known || at - last.at(-1)!.at <= APART)) {
      last.push({ at, statement });
    } else {
      bursts.push([{ at, statement }]);
    }
    groups.set(statement.shape, bursts);
  });
  return [...groups].flatMap(([shape, bursts]) => bursts.filter(b => b.length >= LEAST).map(b => repeatOf(shape, b.map(x => x.statement))))
    .sort((a, b) => b.avoidable - a.avoidable);
}

/** Without threads and times: a log that is one block of queries over and over is a page that was opened again. */
function pageLength(statements: Statement[]): number {
  const n = statements.length;
  if (statements.every(s => s.shape === statements[0]!.shape)) {
    return Math.max(1, n);                      // one query, over and over: that is the loop itself
  }
  for (let length = 2; length <= n / 2; length++) {
    if (n % length === 0 && statements.every((s, i) => s.shape === statements[i % length]!.shape)) {
      return length;
    }
  }
  return n;
}

export function analyse(log: string): Result {
  const statements = parse(log);
  const requests: Request[] = [];
  const open = new Map<string, Request>();
  const timed = statements.some(s => s.thread !== '' && s.time !== null);
  const page = timed ? 0 : pageLength(statements);
  for (const [at, s] of statements.entries()) {
    const known = s.thread !== '' && s.time !== null;
    const current = open.get(s.thread);
    const last = current?.statements.at(-1);
    const together = known
      ? !!last && last.time !== null && s.time! >= last.time && s.time! - last.time <= PAUSE
      : timed || at % page !== 0;
    if (current && together) {
      current.statements.push(s);
    } else {
      const request: Request = { thread: s.thread, time: s.time, statements: [s], repeats: [] };
      open.set(s.thread, request);
      requests.push(request);
    }
  }
  let avoidable = 0;
  for (const r of requests) {
    r.repeats = repeatsOf(r.statements, r.thread !== '' && r.time !== null);
    avoidable += r.repeats.reduce((sum, x) => sum + x.avoidable, 0);
  }
  return { requests, statements: statements.length, avoidable, timed };
}
