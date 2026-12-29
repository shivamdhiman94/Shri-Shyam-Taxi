import type { Account, Role } from '../types';
import { AppProblem, NO_CONNECTION, server } from './supabase';

type Profile = { full_name: string | null; phone: string | null; status: string };

// Asks the server who is signed in. The role only decides what the app shows; the database checks every action
// itself. Throws when the server gives no answer.
export async function loadAccount(): Promise<Account | 'blocked' | 'signedOut'> {
  const { data } = await server().auth.getSession();
  const id = data.session?.user.id;
  if (!id) return 'signedOut';

  const [role, profile] = await Promise.all([
    server().rpc('my_role'),
    server().from('profiles').select('full_name, phone, status').eq('id', id).maybeSingle<Profile>(),
  ]);
  // The server does not accept this login any more.
  if (role.status === 401 || profile.status === 401) return 'signedOut';
  if (role.error || profile.error) {
    const offline = role.status === 0 || profile.status === 0;
    throw new AppProblem(offline ? NO_CONNECTION : 'Something went wrong. Please try again.');
  }
  // The database gives a blocked account no role.
  if (!role.data || !profile.data || profile.data.status === 'blocked') return 'blocked';
  return { id, role: role.data as Role, name: profile.data.full_name, phone: profile.data.phone };
}
