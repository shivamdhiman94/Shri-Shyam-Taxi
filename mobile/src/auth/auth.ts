import {
  createClient,
  isAuthApiError,
  isAuthRetryableFetchError,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { forgetSession, rememberSession, SESSION_KEY, sessionStorage } from './sessionStorage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const supabase: SupabaseClient | null =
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
export class AuthProblem extends Error {}

const BLOCKED = 'This account is blocked. Please contact support: 8433062980';

function server(): SupabaseClient {
  if (!supabase) throw new AuthProblem('Login is not set up yet. The app is not connected to a server.');
  return supabase;
}

function explain(error: unknown): AuthProblem {
  if (error instanceof AuthProblem) return error;
  if (isAuthRetryableFetchError(error) && !error.status) {
    return new AuthProblem('Could not reach the server. Please check your internet and try again.');
  }
  if (isAuthApiError(error)) {
    if (error.status === 429) {
      return new AuthProblem('Too many attempts. Please wait a few minutes and try again.');
    }
    switch (error.code) {
      case 'invalid_credentials':
      case 'phone_not_confirmed':
        return new AuthProblem('The mobile number or password is not correct.');
      case 'otp_expired':
        return new AuthProblem('This OTP is wrong or has expired.');
      case 'weak_password':
        return new AuthProblem('Please choose a stronger password.');
      case 'user_banned':
        return new AuthProblem(BLOCKED);
    }
  }
  return new AuthProblem('Something went wrong. Please try again.');
}

const fullNumber = (phone: string) => `+91${phone}`;

// The database gives a blocked account no role. It also refuses its requests, so if this check
// cannot be made, nothing is exposed.
async function refuseBlocked() {
  const { data, error } = await server().rpc('my_role');
  if (!error && data === null) {
    await logOut();
    throw new AuthProblem(BLOCKED);
  }
}

export async function logIn(phone: string, password: string, remember: boolean) {
  try {
    await forgetSession();
    const { error } = await server().auth.signInWithPassword({ phone: fullNumber(phone), password });
    if (error) throw error;
    await refuseBlocked();
    await rememberSession(remember);
  } catch (error) {
    throw explain(error);
  }
}

export type OtpPurpose = 'signUp' | 'forgotPassword';

export async function sendOtp(phone: string, purpose: OtpPurpose) {
  try {
    const { error } = await server().auth.signInWithOtp({
      phone: fullNumber(phone),
      options: { shouldCreateUser: purpose === 'signUp' },
    });
    // "otp_disabled" means there is no such account. The screen words it so that nobody can use
    // this to find out who has one.
    if (error && error.code !== 'otp_disabled') throw error;
  } catch (error) {
    throw explain(error);
  }
}

// Signs the person in, in memory only. The login is complete after setPassword.
export async function checkOtp(phone: string, otp: string): Promise<{ hadAccount: boolean }> {
  try {
    await forgetSession();
    const { data, error } = await server().auth.verifyOtp({
      phone: fullNumber(phone),
      token: otp,
      type: 'sms',
    });
    if (error) throw error;
    await refuseBlocked();
    // The profile is made when a number is verified for the first time.
    const profile = await server()
      .from('profiles')
      .select('created_at')
      .eq('id', data.user?.id ?? '')
      .maybeSingle<{ created_at: string }>();
    const signedInAt = Date.parse(data.user?.last_sign_in_at ?? '');
    return { hadAccount: signedInAt - Date.parse(profile.data?.created_at ?? '') > 60_000 };
  } catch (error) {
    throw explain(error);
  }
}

// Also signs the account out on every other phone.
export async function setPassword(password: string, remember: boolean) {
  try {
    const { error } = await server().auth.updateUser({ password });
    if (error && error.code !== 'same_password') throw error;
    if (error) await server().auth.signOut({ scope: 'others' });
    await rememberSession(remember);
  } catch (error) {
    throw explain(error);
  }
}

// Signs out on this phone. Other phones stay signed in. The phone forgets the session first, so
// this also works without internet; the server is then told to end it as well.
export async function logOut() {
  const saved = await sessionStorage.getItem(SESSION_KEY);
  await forgetSession();
  const token = saved ? (JSON.parse(saved) as { access_token?: string }).access_token : undefined;
  if (token) void supabase?.auth.admin.signOut(token, 'local').catch(() => undefined);
}

// When the app opens: is someone still signed in from last time?
export async function restoreLogin(): Promise<'signedIn' | 'signedOut' | 'offline'> {
  if (!supabase) return 'signedOut';
  // Without internet the client keeps trying for about 30 seconds. Nobody should wait that long.
  const result = await Promise.race([
    supabase.auth.getSession(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  if (!result) return 'offline';
  const { data, error } = result;
  if (data.session) return 'signedIn';
  return isAuthRetryableFetchError(error) ? 'offline' : 'signedOut';
}

// Only decides whether the app shows the admin menu. The database checks every admin action itself.
export async function hasAdminMenu(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.rpc('my_role');
  return data === 'admin';
}

// Runs when the login ends, also when the server ended it. Returns a function that stops listening.
export function onLoggedOut(listener: () => void): () => void {
  const subscription = supabase?.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') listener();
  });
  return () => subscription?.data.subscription.unsubscribe();
}
