import { useContext, useEffect, useRef, useState } from 'react';
import { Refused } from '../api/action';
import { CodeContext } from './useAction';

// Loads something when the screen opens, when "key" changes and with "again". What is shown stays until the next
// answer.
export function useLoad<T>(load: () => Promise<T>, key = '') {
  const [state, setState] = useState<{ key: string; data: T | null; problem: string | null; loading: boolean }>({
    key,
    data: null,
    problem: null,
    loading: true,
  });
  // Only the answer to the latest request is shown.
  const latest = useRef(0);
  const codes = useContext(CodeContext);
  // "quiet" is for asking regularly: a problem then does not hide what is there.
  const again = async (quiet = false) => {
    const mine = (latest.current += 1);
    if (!quiet) setState((now) => ({ key, data: now.key === key ? now.data : null, problem: null, loading: true }));
    try {
      const data = await load();
      if (mine === latest.current) setState({ key, data, problem: null, loading: false });
    } catch (error) {
      if (mine !== latest.current) return;
      if (error instanceof Refused) codes?.refused();
      const { message } = error as Error;
      setState((now) => ({ ...now, loading: false, problem: quiet && now.data !== null ? null : message }));
    }
  };
  useEffect(() => {
    void again();
    return () => void (latest.current += 1);
  }, [key]);
  const fresh = state.key === key;
  return {
    data: fresh ? state.data : null,
    problem: fresh ? state.problem : null,
    loading: state.loading || !fresh,
    again,
  };
}

type Page<T> = { items: T[]; more: boolean };

// The same for a long list that grows page by page. "last" is the last item that is shown already.
export function usePages<T>(load: (last?: T) => Promise<Page<T>>, key = '') {
  const [added, setAdded] = useState<{ first: Page<T>; items: T[]; more: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const first = useLoad(() => load(), key);
  const list = first.data && (added?.first === first.data ? added : { ...first.data, first: first.data });
  // Asking regularly would make a long list short again.
  const isLong = useRef(false);
  isLong.current = Boolean(list && list === added);
  const again = async (quiet = false) => {
    if (!quiet || !isLong.current) await first.again(quiet);
  };
  const loadMore = async (): Promise<string | null> => {
    if (!list || adding) return null;
    setAdding(true);
    try {
      const next = await load(list.items.at(-1));
      setAdded({ first: list.first, items: [...list.items, ...next.items], more: next.more });
      return null;
    } catch (error) {
      return (error as Error).message;
    } finally {
      setAdding(false);
    }
  };
  return { ...first, items: list?.items ?? null, more: list?.more ?? false, adding, again, loadMore };
}

// Runs something again and again while the screen is open.
export function useEvery(seconds: number, work: () => void) {
  const latest = useRef(work);
  latest.current = work;
  useEffect(() => {
    const timer = setInterval(() => latest.current(), seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds]);
}
