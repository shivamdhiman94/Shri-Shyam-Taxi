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
      case 'otp_expired':
        return new AppProblem('This OTP is wrong or has expired.');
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
  if (found === 'signedOut') {
    await logOut();
    throw new AppProblem('Please ask for a new OTP.');
  }
  account = found;
}

// The same for a new and for a known number, so nobody can use this to find out who has an account.
export async function sendOtp(phone: string) {
  try {
    const { error } = await server().auth.signInWithOtp({
      phone: fullNumber(phone),
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
    verified = null;
  } catch (error) {
    throw explain(error);
  }
}

// An OTP works only once. When it was right but the account could not be loaded, the next try continues from there.
let verified: { phone: string; otp: string } | null = null;

// Logs in, and makes the account when the number is new.
export async function logIn(phone: string, otp: string, remember: boolean) {
  try {
    if (verified?.phone !== phone || verified.otp !== otp) {
      verified = null;
      await forgetSession();
      const { error } = await server().auth.verifyOtp({ phone: fullNumber(phone), token: otp, type: 'sms' });
      if (error) throw error;
      verified = { phone, otp };
    }
    await openAccount();
    await rememberSession(remember);
    verified = null;
  } catch (error) {
    throw explain(error);
  }
}

// Signs out on this phone. Other phones stay signed in. The phone forgets the session first, so
// this also works without internet; the server is then told to end it as well.
export async function logOut() {
  account = null;
  verified = null;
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
