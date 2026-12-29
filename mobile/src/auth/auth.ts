import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { loadAccount } from '../api/account';
import { CodeNeeded } from '../api/action';
import { forgetPhone } from '../api/notifications';
import { AppProblem, NO_CONNECTION, server, supabase } from '../api/supabase';
import type { Account } from '../types';
import { forgetSession, rememberSession, SESSION_KEY, sessionStorage } from './sessionStorage';

export const BLOCKED = 'This account is blocked. Please contact support: 8433062980';

export function explain(error: unknown): AppProblem {
  if (error instanceof AppProblem) return error;
  if (isAuthRetryableFetchError(error) && !error.status) {
    return new AppProblem(NO_CONNECTION);
  }
  if (isAuthApiError(error)) {
    if (error.status === 429) {
      return new AppProblem('Too many attempts. Please wait a few minutes and try again.');
    }
    switch (error.code) {
      case 'invalid_credentials':
      case 'phone_not_confirmed':
        return new AppProblem('The mobile number or password is not correct.');
      case 'otp_expired':
        return new AppProblem('This OTP is wrong or has expired.');
      case 'weak_password':
        return new AppProblem('Please choose a stronger password.');
      case 'insufficient_aal':
        return new CodeNeeded('Enter the code from your authenticator app first.');
      case 'mfa_verification_failed':
      case 'mfa_verification_rejected':
        return new AppProblem('This code is wrong or too old. Please enter the current one.');
      case 'user_banned':
        return new AppProblem(BLOCKED);
    }
  }
  return new AppProblem('Something went wrong. Please try again.');
}

const fullNumber = (phone: string) => `+91${phone}`;

// Who is signed in on this phone. Set once a login is complete, or restored.
let account: Account | null = null;
export const currentAccount = () => account;

async function refuseBlocked(): Promise<never> {
  await logOut();
  throw new AppProblem(BLOCKED);
}

// Nobody gets into the app before the server has said who they are.
async function openAccount() {
  const found = await loadAccount();
  if (found === 'blocked') return refuseBlocked();
  if (found === 'signedOut') throw new AppProblem('Please log in again.');
  account = found;
}

export async function logIn(phone: string, password: string, remember: boolean) {
  try {
    await forgetSession();
    const { error } = await server().auth.signInWithPassword({ phone: fullNumber(phone), password });
    if (error) throw error;
    await openAccount();
    await rememberSession(remember);
  } catch (error) {
    await logOut();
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
    // An OTP works only once, so a check that cannot be made does not stop here. setPassword makes it again.
    if ((await loadAccount().catch(() => null)) === 'blocked') await refuseBlocked();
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
    await openAccount();
    await rememberSession(remember);
  } catch (error) {
    throw explain(error);
  }
}

// Signs out on this phone. Other phones stay signed in. The phone forgets the session first, so
// this also works without internet; the server is then told to end it as well.
export async function logOut() {
  account = null;
  const saved = await sessionStorage.getItem(SESSION_KEY);
  await forgetSession();
  const token = saved ? (JSON.parse(saved) as { access_token?: string }).access_token : undefined;
  if (!token) return;
  // This phone gets no more notifications for the person.
  void forgetPhone(token)
    .catch(() => undefined)
    .then(() => supabase?.auth.admin.signOut(token, 'local'))
    .catch(() => undefined);
}

export type Restored = 'signedIn' | 'signedOut' | 'blocked' | 'offline';

// When the app opens: is someone still signed in from last time, and may they still use the app?
export async function restoreLogin(): Promise<Restored> {
  if (!supabase) return 'signedOut';
  // Without internet the client keeps trying for about 30 seconds. Nobody should wait that long.
  return Promise.race([
    restore(),
    new Promise<Restored>((resolve) => setTimeout(() => resolve('offline'), 8000)),
  ]);
}

async function restore(): Promise<Restored> {
  const { data, error } = await server().auth.getSession();
  if (!data.session) return isAuthRetryableFetchError(error) ? 'offline' : 'signedOut';
  try {
    const found = await loadAccount();
    if (found === 'blocked' || found === 'signedOut') {
      await logOut();
      return found;
    }
    account = found;
    return 'signedIn';
  } catch {
    return 'offline';
  }
}

// Runs when the login ends, also when the server ended it. Returns a function that stops listening.
export function onLoggedOut(listener: () => void): () => void {
  const subscription = supabase?.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') listener();
  });
  return () => subscription?.data.subscription.unsubscribe();
}
