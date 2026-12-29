// Prepares the test project: applies the migrations, turns on sign-in for the made-up numbers and writes ".env".
// It deletes nothing and can run again, for example after a new migration.
// Usage: npm run setup
import { randomInt } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  addressOf,
  cli,
  envFile,
  findProject,
  inTemporaryFolder,
  PHONES,
  readEnv,
  supabaseDir,
} from './project.mjs';

const reference = await findProject();
const target = `--remote=${reference}`;
const people = Object.keys(PHONES);

const keys = JSON.parse(await cli('projects', 'api-keys', target, '--output', 'json'));
const publicKey = keys.find(({ type }) => type === 'publishable').api_key;

// Codes and password stay the same when this runs again.
const old = await readEnv(envFile);
const codes = Object.fromEntries(
  people.map((person) => [person, old[`${person}_OTP`] ?? String(randomInt(100_000, 1_000_000))]),
);
const password = old.PASSWORD ?? `taxi${randomInt(10_000_000, 100_000_000)}`;

await writeFile(
  envFile,
  `# Made by "npm run setup". Only for the test project. Never commit this file.
SUPABASE_URL=${addressOf(reference)}
SUPABASE_PUBLISHABLE_KEY=${publicKey}

# The password of every test person.
PASSWORD=${password}

# The number to type in the app, and the code it accepts.
${people.map((person) => `# ${PHONES[person].slice(2)}\n${person}_OTP=${codes[person]}`).join('\n')}
`,
);

await inTemporaryFolder(async (folder) => {
  // The settings from config.jsonc, where every comment is on a line of its own, with four changes.
  const text = await readFile(path.join(supabaseDir, 'config.jsonc'), 'utf8');
  const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
  config.project_id = 'shri-shyam-taxi-test';
  Object.assign(config.auth.sms, {
    enabled: true,
    test_otp: Object.fromEntries(people.map((person) => [PHONES[person], codes[person]])),
    // Supabase needs an SMS company before it turns on phone sign-in. These details are not real, so the
    // test project cannot send an SMS to anyone.
    twilio: { enabled: true, account_sid: 'none', message_service_sid: 'none', auth_token: 'none' },
  });
  // The tests sign in much more often than people do, and all from one internet address.
  config.auth.rate_limit.token_verifications = 300;
  delete config.auth.hook;
  delete config.functions;

  await mkdir(path.join(folder, 'supabase'));
  await writeFile(path.join(folder, 'supabase', 'config.json'), JSON.stringify(config, null, 2));
  await cp(path.join(supabaseDir, 'migrations'), path.join(folder, 'supabase', 'migrations'), { recursive: true });

  await cli('db', 'push', target, '--yes', '--workdir', folder);
  console.log('Migrations: all applied');
  await cli('config', 'push', target, '--yes', '--workdir', folder);
  console.log('Sign-in settings: applied');
});
console.log(`Numbers, codes and password: ${path.relative(process.cwd(), envFile)}`);
