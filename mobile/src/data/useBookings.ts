import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { loadBookings, PAGE } from '../api/bookings';
import type { Restored } from '../auth/auth';
import type { Booking, BookingFilter } from '../types';

// A list of the bookings the person made, or received, that grows page by page. "checkLogin" asks the server whether
// the login still counts, because a blocked person would just get an empty list.
export function useBookings(customerId: string, checkLogin: () => Promise<Restored>, received = false) {
  // Empty until the first answer.
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Only the answer to the latest request is shown.
  const latest = useRef(0);
  const shown = useRef<BookingFilter | null>(null);

  // With the same filter, the old list stays until the new one arrives, and stays as long as it was.
  const load = async (filter: BookingFilter, size = PAGE, isChecked = false) => {
    const mine = (latest.current += 1);
    const again = shown.current === filter;
    shown.current = filter;
    if (!again) setBookings(null);
    setProblem(null);
    setAdding(false);
    try {
      const limit = Math.min(Math.max(size, again ? (bookings?.length ?? 0) : 0), 200);
      const [page, login] = await Promise.all([
        loadBookings(customerId, filter, { limit, received }),
        isChecked ? 'signedIn' : checkLogin(),
      ]);
      if (mine !== latest.current || login === 'blocked' || login === 'signedOut') return;
      setBookings(page.bookings);
      setMore(page.more);
    } catch (error) {
      if (mine === latest.current) setProblem((error as Error).message);
    }
  };

  const loadMore = async () => {
    const last = bookings?.at(-1);
    if (!last || !shown.current || adding) return;
    const mine = latest.current;
    setAdding(true);
    try {
      const [page, login] = await Promise.all([
        loadBookings(customerId, shown.current, { before: last.number, received }),
        checkLogin(),
      ]);
      if (mine !== latest.current || login === 'blocked' || login === 'signedOut') return;
      setBookings([...bookings!, ...page.bookings]);
      setMore(page.more);
    } catch (error) {
      if (mine === latest.current) Alert.alert('Could not load more', (error as Error).message);
    } finally {
      if (mine === latest.current) setAdding(false);
    }
  };

  return { bookings, more, problem, adding, load, loadMore };
}
export type BookingList = ReturnType<typeof useBookings>;
