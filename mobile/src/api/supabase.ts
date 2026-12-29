import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { SESSION_KEY, sessionStorage } from '../auth/sessionStorage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// The only connection of the app. It carries the login, so everything that asks the server uses this one.
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: sessionStorage,
          storageKey: SESSION_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

// Tokens are renewed only while the app is open.
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

// An error with a message that can be shown to the person.
export class AppProblem extends Error {}

export const NO_CONNECTION = 'Could not reach the server. Please check your internet and try again.';

export function server(): SupabaseClient {
  if (!supabase) throw new AppProblem('Login is not set up yet. The app is not connected to a server.');
  return supabase;
}
