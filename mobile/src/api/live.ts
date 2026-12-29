import type { RealtimeChannel } from '@supabase/supabase-js';
import { newId } from './action';
import { supabase } from './supabase';

// Tells when a row was added or changed. The server sends only rows that the person may read. This is an extra: the
// screens also ask by themselves, because a phone can lose this connection without noticing.
export function onChange(table: string, filter: string | undefined, listener: () => void): () => void {
  if (!supabase) return () => undefined;
  const channel: RealtimeChannel = supabase
    .channel(`${table}-${newId()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, listener)
    .subscribe();
  return () => void supabase!.removeChannel(channel);
}
