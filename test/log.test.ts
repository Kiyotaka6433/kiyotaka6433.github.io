import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyse, parse, shapeOf } from '../src/fetchwise/log';

const recorded = readFileSync(new URL('../src/fetchwise/petclinic.log', import.meta.url), 'utf8');

describe('the recorded PetClinic log', () => {
  const result = analyse(recorded);
  it('has 28 queries in four requests', () => {
    expect(result.statements).toBe(28);
    expect(result.requests.map(r => r.statements.length)).toEqual([7, 5, 9, 7]);
  });
  it('finds the three loops, and leaves the page of one owner alone', () => {
    expect(result.requests.map(r => r.repeats.map(x => [x.table, x.times, x.identical, x.column, x.avoidable]))).toEqual([
      [['pets', 5, false, 'owner_id', 4]], [], [['types', 7, true, null, 6]], [['vet_specialties', 5, false, 'vet_id', 4]]]);
    expect(result.avoidable).toBe(14);
  });
});

describe('other kinds of log', () => {
  it('reads show_sql, which has no threads or times', () => {
    const log = ['Hibernate: select * from post', ...Array(20).fill('Hibernate: select * from comment where post_id=?')].join('\n');
    const { requests, avoidable } = analyse(log);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.repeats[0]).toMatchObject({ table: 'comment', column: 'post_id', times: 20, avoidable: 18 });
    expect(avoidable).toBe(18);
  });
  it('reads formatted SQL over many lines', () => {
    const one = 'Hibernate: \n    select\n        c1_0.id,\n        c1_0.text \n    from\n        comment c1_0 \n    where\n        c1_0.post_id=?\n';
    expect(parse(one.repeat(3))).toHaveLength(3);
    expect(analyse(one.repeat(3)).requests[0]!.repeats[0]).toMatchObject({ table: 'comment', times: 3 });
  });
  it('does not blame a page that was simply opened three times', () => {
    const page = ['a', 'b', 'c', 'd', 'e', 'f'].map(t => `Hibernate: select * from ${t} where id=?`).join('\n');
    expect(analyse([page, page, page].join('\n')).avoidable).toBe(0);
  });
  it('does not blame a small page that was opened three times either', () => {
    const page = 'Hibernate: select * from owner where id=?\nHibernate: select * from types order by name';
    const result = analyse([page, page, page].join('\n'));
    expect(result.avoidable).toBe(0);
    expect(result.requests).toHaveLength(3);
  });
  it('still sees a loop when nothing else was pasted', () => {
    expect(analyse(Array(20).fill('Hibernate: select * from comment where post_id=?').join('\n')).avoidable).toBe(18);
  });
  it('says whether requests could be told apart', () => {
    expect(analyse('Hibernate: select 1 from a').timed).toBe(false);
    expect(analyse(recorded).timed).toBe(true);
  });
  it('reads the default Spring Boot format, with the application and the thread in brackets', () => {
    const line = (thread: string, second: string, sql: string) => `2026-12-31T19:19:${second}+05:30 DEBUG 4242 --- [main-app] [${thread}] org.hibernate.SQL                        : ${sql}`;
    const log = [
      line('nio-8080-exec-1', '01.000', 'select * from post'), line('nio-8080-exec-2', '01.001', 'select * from post'),
      ...[2, 3, 4].flatMap(n => [line('nio-8080-exec-1', `01.0${n}0`, 'select * from comment where post_id=?'), line('nio-8080-exec-2', `01.0${n}1`, 'select * from tag where id=1')]),
    ].join('\n');
    const { requests } = analyse(log);
    expect(requests.map(r => r.thread)).toEqual(['nio-8080-exec-1', 'nio-8080-exec-2']);
    expect(requests.map(r => r.repeats[0]!.table)).toEqual(['comment', 'tag']);
  });
  it('sees two loops that take turns', () => {
    const log = ['Hibernate: select * from c', ...Array(4).fill('Hibernate: select * from a where x=?\nHibernate: select * from b where y=?')].join('\n');
    expect(analyse(log).requests[0]!.repeats.map(r => r.times)).toEqual([4, 4]);
  });
  it('never calls repeated writes an N+1, and ignores other text', () => {
    expect(analyse(Array(9).fill('Hibernate: insert into a (id) values (?)').join('\n')).avoidable).toBe(0);
    expect(analyse('hello\nworld').statements).toBe(0);
  });
  it('treats different values as the same query, but knows a query that is repeated exactly', () => {
    expect(shapeOf("select * from a1_0 where id = 42 and n='it''s'")).toBe('select * from a1_0 where id = ? and n=?');
    expect(shapeOf('select 1 from a where id in (1, 2,3)')).toBe('select ? from a where id in (?, …)');
    expect(analyse([1, 2, 3].map(i => `select * from a where id=${i}`).join('\n')).requests[0]!.repeats[0]!.identical).toBe(false);
    expect(analyse(Array(3).fill('select * from a where id=7').join('\n')).requests[0]!.repeats[0]!.identical).toBe(true);
  });
});
