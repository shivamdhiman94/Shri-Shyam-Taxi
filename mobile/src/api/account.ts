import type { Account, ApplicationStatus, Role } from '../types';
import { AppProblem, NO_CONNECTION, server } from './supabase';

type Profile = {
  full_name: string | null;
  phone: string | null;
  status: string;
  customers: { city: string | null } | null;
  suppliers: { business_name: string; city: string; status: ApplicationStatus } | null;
};
const PROFILE = 'full_name, phone, status, customers(city), suppliers(business_name, city, status)';

// Asks the server who is signed in. The role only decides what the app shows; the database checks every action
// itself. Throws when the server gives no answer.
export async function loadAccount(): Promise<Account | 'blocked' | 'signedOut'> {
  const { data } = await server().auth.getSession();
  const user = data.session?.user;
  if (!user) return 'signedOut';
  const { id } = user;

  const [role, profile] = await Promise.all([
    server().rpc('my_role'),
    server().from('profiles').select(PROFILE).eq('id', id).maybeSingle<Profile>(),
  ]);
  // The server does not accept this login any more.
  if (role.status === 401 || profile.status === 401) return 'signedOut';
  if (role.error || profile.error) {
    throw failed(role.error ? role.status : profile.status);
  }
  // The account was deleted, perhaps on another phone. Everyone else has a number.
  if (profile.data && !profile.data.phone) return 'signedOut';
  // The database gives a blocked account no role.
  if (!role.data || !profile.data || profile.data.status === 'blocked') return 'blocked';
  const { full_name, phone, customers, suppliers } = profile.data;
  return {
    id,
    role: role.data as Role,
    name: full_name,
    phone,
    city: customers?.city ?? null,
    application: suppliers && {
      businessName: suppliers.business_name,
      city: suppliers.city,
      status: suppliers.status,
    },
    // Nobody signs up with an address. The owner adds one as a label: "Make someone an admin" in supabase/README.md.
    maySetUpCodes: Boolean(user.email) && role.data !== 'admin',
  };
}

export const failed = (status: number) =>
  new AppProblem(status === 0 ? NO_CONNECTION : 'Something went wrong. Please try again.');

// Each change below names the one person it is for. An admin may edit everyone, so without that it would change
// every person. The answers say whether the database accepted the change; it refuses blocked people.

type Answer = { data: unknown[] | null; error: { code: string } | null; status: number };

function accepted({ data, error, status }: Answer): boolean {
  if (error && error.code !== '42501') throw failed(status);
  return data?.length === 1;
}

export async function savePersonalInformation(id: string, name: string, city: string): Promise<boolean> {
  const profile = await server().from('profiles').update({ full_name: name }).eq('id', id).select('id');
  if (!accepted(profile)) return false;
  return accepted(await server().from('customers').update({ city: city || null }).eq('id', id).select('id'));
}

// Sends the application, or corrects it while it waits. The database makes every new one "pending".
export async function saveApplication(account: Account, businessName: string, city: string): Promise<boolean> {
  const values = { business_name: businessName, city };
  if (!account.application) {
    const answer = await server().from('suppliers').insert({ id: account.id, ...values }).select('id');
    // 23505: there already is one, for example when the answer to the first try got lost. Then correct that one.
    if (answer.error?.code !== '23505') return accepted(answer);
  }
  return accepted(await server().from('suppliers').update(values).eq('id', account.id).select('id'));
}
