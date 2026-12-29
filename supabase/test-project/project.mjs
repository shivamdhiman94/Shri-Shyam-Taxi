// The test project is a second Supabase project that holds only made-up people and bookings. Everything here
// reaches it through this file. The project is looked up by its name, and the real one is refused.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv, promisify } from 'node:util';

const NAME = 'shri-shyam-taxi-test';
const here = import.meta.dirname;
export const supabaseDir = path.dirname(here);
export const envFile = path.join(here, '.env');

// Made-up numbers. No operator is known for the numbers that start with 6400. The test project accepts one
// fixed code for each and sends them no SMS. The codes and the password are only in ".env".
export const PHONES = {
  CUSTOMER: '916400000001',
  OTHER_CUSTOMER: '916400000002',
  BLOCKED_CUSTOMER: '916400000003',
  // Has no account, for trying out the sign-up.
  NEW_PERSON: '916400000004',
  SUPPLIER: '916400000011',
  DRIVER: '916400000021',
  ADMIN: '916400000091',
};

export const readEnv = async (file) => parseEnv(await readFile(file, 'utf8').catch(() => ''));

// Runs the Supabase CLI, which is signed in to the account of the owner.
export async function cli(...args) {
  const program = createRequire(import.meta.url).resolve('supabase/dist/supabase.js');
  const env = { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' };
  try {
    const all = [program, '--agent', 'no', ...args];
    return (await promisify(execFile)(process.execPath, all, { env, maxBuffer: 1e8 })).stdout;
  } catch ({ stdout, stderr }) {
    throw new Error(`supabase ${args.slice(0, 2).join(' ')} failed:\n${stdout}${stderr}`);
  }
}

export const addressOf = (reference) => `https://${reference}.supabase.co`;

// The reference is what Supabase calls the id of a project.
export async function findProject() {
  const projects = JSON.parse(await cli('projects', 'list', '--output', 'json'));
  const found = projects.filter(({ name }) => name === NAME);
  if (found.length !== 1) throw new Error(`Found ${found.length} projects named "${NAME}" instead of 1.`);
  const [{ ref, status }] = found;
  const real = await readEnv(path.join(here, '..', '..', 'mobile', '.env'));
  if (real.EXPO_PUBLIC_SUPABASE_URL?.includes(ref)) throw new Error('That is the real project. Stopped.');
  if (status !== 'ACTIVE_HEALTHY') {
    throw new Error(`The test project is ${status}. After a week without use, restore it in the dashboard.`);
  }
  return ref;
}

// Runs work in a temporary folder, so that the CLI writes nothing into this one.
export async function inTemporaryFolder(work) {
  const folder = await mkdtemp(path.join(tmpdir(), 'shri-shyam-taxi-test-'));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}

export async function openProject() {
  const reference = await findProject();
  const env = await readEnv(envFile);
  if (env.SUPABASE_URL !== addressOf(reference)) throw new Error('Run "npm run setup" first.');

  const people = Object.fromEntries(
    Object.entries(PHONES).map(([person, phone]) => [person, { phone: `+${phone}`, otp: env[`${person}_OTP`] }]),
  );

  // Runs SQL with the rights of the SQL editor in the dashboard. Returns the rows of the last query.
  const sql = (text) =>
    inTemporaryFolder(async (folder) => {
      const file = path.join(folder, 'query.sql');
      await writeFile(file, text);
      const target = `--remote=${reference}`;
      const query = ['db', 'query', target, '--file', file, '--yes', '--output', 'json', '--workdir', folder];
      return JSON.parse(await cli(...query));
    });

  // Calls the web API the way the app does: with the public key, and the login token of a person. A file is sent as
  // it is, with its type.
  const call = async (method, route, body, token, type) => {
    const answer = await fetch(env.SUPABASE_URL + route, {
      method,
      headers: {
        'Content-Type': type ?? 'application/json',
        Prefer: 'return=representation',
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: type ? body : body && JSON.stringify(body),
    });
    const text = await answer.text();
    const isJson = answer.headers.get('content-type')?.includes('json');
    return { status: answer.status, body: isJson && text ? JSON.parse(text) : null };
  };

  return { sql, call, people, password: env.PASSWORD };
}
