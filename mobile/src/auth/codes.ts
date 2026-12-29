import { AppProblem, server } from '../api/supabase';
import { explain } from './auth';

// The second step of admins: a code from the authenticator app. The server checks the code, how old it is, and that it
// came from the app that belongs to this admin. Without it, an admin has no more rights than anyone else.

export async function needsCode(): Promise<boolean> {
  const { data, error } = await server().auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw explain(error);
  if (data.currentLevel !== 'aal2') return true;
  // The server counts a code for 12 hours. Asking a little earlier avoids pages that suddenly look empty.
  const times = data.currentAuthenticationMethods.flatMap((one) =>
    typeof one === 'object' && one.method === 'totp' ? [one.timestamp] : [],
  );
  return Math.max(0, ...times) * 1000 < Date.now() - 11.9 * 3_600_000;
}

async function verifiedApp(): Promise<string | null> {
  const { data, error } = await server().auth.mfa.listFactors();
  if (error) throw explain(error);
  return data.totp[0]?.id ?? null;
}
export const hasCodes = async () => (await verifiedApp()) !== null;

export async function enterCode(code: string): Promise<void> {
  const factorId = await verifiedApp();
  if (!factorId) throw new AppProblem('No authenticator app is set up for this account.');
  const { error } = await server().auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw explain(error);
}

export type NewCodes = { id: string; secret: string; link: string };

// A set-up that was not finished before is removed first, because its secret cannot be shown again.
export async function startCodes(): Promise<NewCodes> {
  const { mfa } = server().auth;
  const { data: found, error: problem } = await mfa.listFactors();
  if (problem) throw explain(problem);
  for (const factor of found.all) {
    if (factor.status !== 'verified') await mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await mfa.enroll({ factorType: 'totp', issuer: 'Shri Shyam Taxi' });
  if (error) throw explain(error);
  return { id: data.id, secret: data.totp.secret, link: data.totp.uri };
}
export async function finishCodes(id: string, code: string): Promise<void> {
  const { error } = await server().auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) throw explain(error);
}
