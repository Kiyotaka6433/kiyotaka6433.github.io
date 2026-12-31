import { useCallback, useEffect, useState } from 'react';
import type { Finding, Proof, Report } from './report';

/** What the page of one request looked like, and the whole report as fetchwise returned it right after. */
interface Step { path: string; findings: Finding[]; proofs: Proof[] }
interface Recording { application: string; mode: string; startedAt: number; steps: Step[] }
export interface Run {
  current: Report | null;
  /** How many pages had been opened. */
  at: number;
  path: string;
  playing: boolean;
  failed: boolean;
  toggle: () => void;
}

const EACH = 220;

export function useRun(): Run {
  const [recording, setRecording] = useState<Recording | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const length = recording?.steps.length ?? 0;

  useEffect(() => {
    fetch('run.json').then(r => (r.ok ? (r.json() as Promise<Recording>) : Promise.reject(new Error(String(r.status)))))
      .then(all => { setRecording(all); setAt(all.steps.length); }, () => setFailed(true));
  }, []);

  useEffect(() => {
    if (!playing) {
      return;
    }
    if (at >= length) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setAt(at + 1), EACH);
    return () => clearTimeout(timer);
  }, [playing, at, length]);

  const toggle = useCallback(() => {
    setAt(playing ? length : 1);
    setPlaying(!playing);
  }, [playing, length]);

  const step = recording?.steps[at - 1];
  return {
    current: recording && step
      ? { application: recording.application, mode: recording.mode, startedAt: recording.startedAt, seen: [], findings: step.findings, proofs: step.proofs }
      : null,
    at, path: step?.path ?? '', playing, failed, toggle,
  };
}
