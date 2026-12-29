import { failed } from './account';
import { AppProblem, server } from './supabase';

// The server wants a new code from the authenticator app before it goes on.
export class CodeNeeded extends AppProblem {}
// The server refused. The login may have ended, or the person has another role now.
export class Refused extends AppProblem {}

type Problem = { code: string; message: string } | null;

// Errors that start with "PT", and "P0001", are written in the migrations for the person who reads them.
export function check(error: Problem, status: number): void {
  if (!error) return;
  if (error.code === 'PT403') throw new CodeNeeded(error.message);
  if (error.code === '42501') throw new Refused('You cannot do this.');
  if (/^PT4\d\d$|^P0001$/.test(error.code)) throw new AppProblem(`${error.message}.`);
  if (error.code === '23505') throw new AppProblem('This is already saved.');
  if (error.code === '23514' || error.code === '22P02') throw new AppProblem('Please check the details.');
  throw failed(status);
}

// Calls one of the actions of the database.
export async function action<T = void>(name: string, values: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await server().rpc(name, values);
  check(error, status);
  return data as T;
}

// Has to be different each time, but is not a secret.
export const newId = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
