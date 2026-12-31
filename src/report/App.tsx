import { useCallback, useDeferredValue, useMemo, useReducer, useState, type ReactNode } from 'react';
import { Detail } from './Detail';
import { List, Toolbar } from './Finder';
import { useCount } from './hooks';
import { idOf, proofFor, type Finding, type Report } from './report';
import { Skyline } from './Skyline';
import { count, number } from './text';
import { useRun, type Run } from './useRun';
import { arrange, bestOf, changeOf, coveredBy, left, type View } from './view';

const NOTHING: Finding[] = [];
const narrow = matchMedia('(max-width: 800px)');

/** The page of fetchwise 0.4.0, showing a run that was recorded with Spring PetClinic instead of a running application. */
export function App() {
  const run = useRun();
  if (!run.current) {
    return (
      <Hero run={run}>
        <h1>{run.failed ? 'The recorded run could not be loaded' : 'Loading the recorded run'}</h1>
        <p className="since">{run.failed ? 'Reload the page to try again.' : 'One moment.'}</p>
      </Hero>
    );
  }
  return run.current.findings.length > 0
    ? <Findings current={run.current} run={run} />
    : (
      <Hero run={run}>
        <h1>No N+1 queries so far</h1>
        <p className="since">fetchwise names one after it has seen it three times.</p>
      </Hero>
    );
}

function Findings({ current, run }: { current: Report; run: Run }) {
  const [view, change] = useReducer(
    (before: View, part: Partial<View>): View => ({ ...before, ...part }), { text: '', kind: 'all', sort: 'queries' });
  const [chosen, setChosen] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [tried, setTried] = useState<ReadonlySet<string>>(() => new Set());

  const findings = current.findings ?? NOTHING;
  // Typing stays quick while a long list catches up.
  const wanted = useDeferredValue(view);
  const all = useMemo(() => arrange(findings, { text: '', kind: 'all', sort: wanted.sort }).flatMap(g => g.findings), [findings, wanted.sort]);
  const groups = useMemo(() => arrange(findings, wanted), [findings, wanted]);
  const shown = useMemo(() => groups.flatMap(g => g.findings), [groups]);
  const visible = useMemo(() => new Set(shown.map(idOf)), [shown]);
  const most = useMemo(() => Math.max(1, ...findings.map(f => f.avoidableQueries)), [findings]);

  const selected = shown.find(f => idOf(f) === chosen) ?? shown[0];
  const selectedId = selected ? idOf(selected) : null;
  const total = left(findings, new Set());
  const changes = useMemo(() => new Set(findings.map(changeOf)), [findings]);
  const triedNow = [...changes].filter(change => tried.has(change)).length;
  const best = useMemo(() => bestOf(findings, tried), [findings, tried]);
  const covers = useMemo(() => (selected ? coveredBy(selected, findings) : NOTHING), [selected, findings]);
  const withThis = left(findings, new Set(selected ? [...tried, changeOf(selected)] : tried));
  const remaining = useCount(left(findings, tried));

  const choose = useCallback((id: string) => {
    setChosen(id);
    // On a narrow screen the details are below the list.
    if (narrow.matches) {
      requestAnimationFrame(() => document.querySelector('article')?.scrollIntoView({ block: 'start' }));
    }
  }, []);
  const chooseTower = useCallback((id: string) => {
    change({ text: '', kind: 'all' });
    choose(id);
  }, [choose]);
  const toggle = (change: string) => setTried(before => {
    const after = new Set(before);
    if (!after.delete(change)) {
      after.add(change);
    }
    return after;
  });

  const tryBest = () => {
    if (best) {
      toggle(changeOf(best));
      change({ text: '', kind: 'all' });
      setChosen(idOf(best));
    }
  };

  return (
    <>
      <Hero run={run}>
        <div className="headline">
          <div>
            <h1>
              <span className="big">{number(remaining)}</span>{' '}
              <span>
                {triedNow === 0
                  ? `${total === 1 ? 'query' : 'queries'} PetClinic didn’t need`
                  : `of ${number(total)} left with ${count(triedNow, 'fix', 'fixes')}`}
              </span>
            </h1>
            <p className="since">In {count(findings.length, 'place')}, after {count(run.at, 'page view')}</p>
          </div>
          <div className="actions">
            <button type="button" disabled={!best} onClick={tryBest}>{triedNow === 0 ? 'Try the best fix' : 'Try the next best'}</button>
            <button type="button" className="quiet" onClick={() => setTried(triedNow === 0 ? changes : new Set())}>
              {triedNow === 0 ? 'Try all' : 'Undo all'}
            </button>
          </div>
        </div>
        <Skyline
          findings={all} visible={visible} tried={tried} selected={selectedId} pointed={pointed}
          onPoint={setPointed} onChoose={chooseTower}
        />
      </Hero>
      <main aria-label="Findings">
        <h2 className="unseen">Where they come from</h2>
        <Toolbar view={view} onChange={change} />
        {selected ? (
          <div className="columns">
            <List
              groups={groups} most={most} tried={tried} selected={selectedId} pointed={pointed}
              onPoint={setPointed} onChoose={choose}
            />
            <Detail
              key={selectedId} finding={selected} tried={tried.has(changeOf(selected))} playAtOnce={selectedId === chosen}
              covers={covers} proof={proofFor(current, selected)}
              onTry={() => toggle(changeOf(selected))} leaves={`${number(withThis)} of ${number(total)}`}
            />
          </div>
        ) : (
          <p className="nomatch">
            Nothing matches.{' '}
            <button type="button" onClick={() => change({ text: '', kind: 'all' })}>Show everything</button>
          </p>
        )}
      </main>
    </>
  );
}

function Hero({ run, children }: { run: Run; children: ReactNode }) {
  return (
    <header aria-label="Queries">
      <div className="top">
        <span className="brand">fetchwise</span>
        <span className="run">
          <span className={run.playing ? 'status live' : 'status'}>
            {run.playing ? run.path : 'Recorded with Spring PetClinic'}
          </span>
          {run.current ? (
            <button type="button" className="again" onClick={run.toggle}>{run.playing ? 'Skip to the end' : 'Watch it fill up'}</button>
          ) : null}
        </span>
      </div>
      {children}
    </header>
  );
}
