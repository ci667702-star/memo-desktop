import { useCallback, useEffect, useRef, useState } from 'react';

// Every mounted autosave registers its flush here, so navigation and the window lock can
// finish pending saves first (flushAllAutosaves) and nothing typed is lost.
const registry = new Set();

export function flushAllAutosaves() {
  return Promise.all([...registry].map((flush) => flush().catch(() => {})));
}

/**
 * Saves `value` with `save(value)` once it has stopped changing for `delay` ms.
 * `docKey` names the document being edited; when it changes, a pending save of the previous
 * document is written first and the new value is taken as already saved.
 * Saves run one after another. A failed save stays pending until `retry()` or the next edit.
 * Returns { status: 'saved' | 'dirty' | 'saving' | 'error', flush, retry }.
 */
export function useAutosave({ docKey, value, save, delay = 600, enabled = true, onError }) {
  const serialized = JSON.stringify(value);
  const [status, setStatus] = useState('saved');
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const st = useRef(null);
  if (st.current === null) st.current = { key: docKey, saved: serialized, pending: null, failed: null, timer: null, chain: Promise.resolve(), alive: true };

  const run = useCallback(() => {
    const s = st.current;
    if (s.timer) clearTimeout(s.timer);
    s.timer = null;
    const job = s.pending;
    s.pending = null;
    if (!job) return s.chain;
    s.chain = s.chain.then(async () => {
      if (s.alive) setStatus('saving');
      try {
        await job.save(job.value);
        if (s.key === job.key) s.saved = job.serialized;
        if (s.failed === job) s.failed = null;
        if (s.alive && !s.pending) setStatus('saved');
      } catch (err) {
        if (!s.pending) {
          s.failed = job;
          if (s.alive) setStatus('error');
        }
        if (errorRef.current) errorRef.current(err);
      }
    });
    return s.chain;
  }, []);

  useEffect(() => {
    const s = st.current;
    if (s.key !== docKey) {
      run();
      s.key = docKey;
      s.saved = serialized;
      s.failed = null;
      setStatus('saved');
      return;
    }
    if (!enabled || serialized === s.saved) {
      if (!s.pending && !s.failed) setStatus('saved');
      return;
    }
    s.pending = { key: docKey, value, save, serialized };
    s.failed = null;
    setStatus('dirty');
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(run, delay);
    // value and save are read from this render only when the text itself changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, serialized, enabled, delay, run]);

  useEffect(() => {
    const s = st.current;
    s.alive = true;
    registry.add(run);
    return () => {
      s.alive = false;
      registry.delete(run);
      run();
    };
  }, [run]);

  const retry = useCallback(() => {
    const s = st.current;
    if (s.failed && !s.pending) s.pending = s.failed;
    s.failed = null;
    return run();
  }, [run]);

  return { status, flush: run, retry };
}

export const SAVE_LABEL = { saved: '저장됨', dirty: '입력 중…', saving: '저장 중…', error: '저장하지 못함' };
