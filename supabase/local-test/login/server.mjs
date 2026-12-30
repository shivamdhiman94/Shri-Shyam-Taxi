// Starts everything a login needs, on this computer only: a temporary database with our migrations, the real
// Supabase Auth server with the settings from config.jsonc, and our send-sms function with a stand-in for
// MSG91. Nothing here has an address of a real project, and no SMS is sent.
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, request as sendRequest } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { applyMigrations, startDatabase, supabaseDir } from '../database.mjs';

const here = import.meta.dirname;
const program = (name) => (process.platform === 'win32' ? `${name}.exe` : name);
const authServer = path.join(here, 'tools', program('auth-server'));
const functionDir = path.join(supabaseDir, 'functions', 'send-sms');

// The settings under test. In config.jsonc every comment is on a line of its own.
const config = await readFile(path.join(supabaseDir, 'config.jsonc'), 'utf8');
export const settings = JSON.parse(config.replace(/^\s*\/\/.*$/gm, '')).auth;
export const otpSeconds = settings.sms.otp_expiry;
export const waitSeconds = parseInt(settings.sms.max_frequency, 10);
// What the function tells MSG91.
const otpMinutes = /otpMinutes: (\d+)/.exec(await readFile(path.join(functionDir, 'index.ts'), 'utf8'))[1];

export async function startLogin() {
  if (!existsSync(authServer)) throw new Error('The Auth server is missing. README.md says how to build it.');
  const database = await startDatabase();
  const programs = [];
  const logs = {};
  let gateway;

  const run = (name, command, args, env) => {
    const child = spawn(command, args, { env: { ...process.env, ...env }, windowsHide: true });
    logs[name] = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (logs[name] += text));
    return child;
  };
  const stop = async () => {
    gateway?.closeAllConnections();
    gateway?.close();
    for (const child of programs) child.kill();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await database.stop();
  };

  try {
    const [authPort, functionPort, gatewayPort] = [await freePort(), await freePort(), await freePort()];
    const address = `http://127.0.0.1:${gatewayPort}`;
    const tokenSecret = randomBytes(32).toString('hex');
    const hookSecret = `v1,whsec_${randomBytes(32).toString('base64')}`;
    const publicKey = signToken({ role: 'anon' }, tokenSecret);
    const secretKey = signToken({ role: 'service_role' }, tokenSecret);

    // The database tests use a simplified "auth" schema. Here the Auth server makes its own, the real one.
    const superuser = await database.connect('supabase_admin');
    await superuser.query(`
      drop table auth.mfa_factors, auth.sessions, auth.identities, auth.one_time_tokens;
      drop table auth.users cascade;
      drop type auth.factor_type, auth.factor_status;
      drop function auth.uid(), auth.role(), auth.jwt();
      alter schema auth owner to supabase_auth_admin;
      alter role supabase_auth_admin password '${database.password}';
      alter role supabase_auth_admin set search_path = 'auth';
      grant create on database postgres to supabase_auth_admin;
      create role authenticator login noinherit password '${database.password}';
      grant anon, authenticated, service_role to authenticator;
    `);
    const authSettings = {
      DATABASE_URL:
        `postgres://supabase_auth_admin:${database.password}@127.0.0.1:${database.port}/postgres?sslmode=disable`,
      DB_NAMESPACE: 'auth',
      GOTRUE_DB_DRIVER: 'postgres',
      GOTRUE_DB_MIGRATIONS_PATH: path.join(here, 'tools', 'auth-migrations'),
      GOTRUE_API_HOST: '127.0.0.1',
      PORT: authPort,
      API_EXTERNAL_URL: 'http://localhost',
      GOTRUE_SITE_URL: 'http://localhost',
      GOTRUE_JWT_SECRET: tokenSecret,
      GOTRUE_JWT_AUD: 'authenticated',
      GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
      GOTRUE_JWT_ADMIN_ROLES: 'service_role',
      GOTRUE_JWT_EXP: settings.jwt_expiry,
      GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: settings.enable_refresh_token_rotation,
      GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: settings.refresh_token_reuse_interval,
      GOTRUE_PASSWORD_MIN_LENGTH: settings.minimum_password_length,
      GOTRUE_PASSWORD_REQUIRED_CHARACTERS: requiredCharacters(settings.password_requirements),
      GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION: settings.email.secure_password_change,
      GOTRUE_EXTERNAL_EMAIL_ENABLED: settings.email.enabled,
      // On for these tests only. In config.jsonc, phone sign-in and the hook stay off until the owner approves.
      GOTRUE_EXTERNAL_PHONE_ENABLED: true,
      GOTRUE_HOOK_SEND_SMS_ENABLED: true,
      GOTRUE_HOOK_SEND_SMS_URI: `http://127.0.0.1:${functionPort}/`,
      GOTRUE_HOOK_SEND_SMS_SECRETS: hookSecret,
      GOTRUE_SMS_AUTOCONFIRM: !settings.sms.enable_confirmations,
      GOTRUE_SMS_OTP_LENGTH: settings.sms.otp_length,
      GOTRUE_SMS_OTP_EXP: settings.sms.otp_expiry,
      GOTRUE_SMS_MAX_FREQUENCY: settings.sms.max_frequency,
      // Lets a test choose the internet address it comes from.
      GOTRUE_RATE_LIMIT_HEADER: 'x-test-address',
      GOTRUE_RATE_LIMIT_SMS_SENT: settings.rate_limit.sms_sent,
      GOTRUE_RATE_LIMIT_OTP: settings.rate_limit.sign_in_sign_ups,
      GOTRUE_RATE_LIMIT_VERIFY: settings.rate_limit.token_verifications,
      GOTRUE_RATE_LIMIT_TOKEN_REFRESH: settings.rate_limit.token_refresh,
      GOTRUE_MFA_TOTP_ENROLL_ENABLED: settings.mfa.totp.enroll_enabled,
      GOTRUE_MFA_TOTP_VERIFY_ENABLED: settings.mfa.totp.verify_enabled,
      GOTRUE_MFA_PHONE_ENROLL_ENABLED: settings.mfa.phone.enroll_enabled,
      GOTRUE_MFA_PHONE_VERIFY_ENABLED: settings.mfa.phone.verify_enabled,
      GOTRUE_LOG_LEVEL: 'info',
    };
    const migrating = run('migrate', authServer, ['migrate'], authSettings);
    if (await new Promise((resolve) => migrating.on('exit', resolve))) throw new Error(logs.migrate.slice(-2000));
    await superuser.query(`
      grant all on all tables in schema auth to postgres;
      grant usage on schema auth to anon, authenticated, service_role;
    `);
    // "postgres" has the rights of the SQL editor in the Supabase dashboard.
    const owner = await database.connect('postgres');
    await applyMigrations(owner);

    programs.push(
      run('auth', authServer, ['serve'], authSettings),
      // The function may use the network of this computer only, so it could not reach MSG91 even by mistake.
      run('function', denoProgram(), [
        ...['run', '--no-lock', '--allow-env', '--allow-net=127.0.0.1'],
        ...['--config', path.join(functionDir, 'deno.json')],
        path.join(here, 'send-sms.ts'),
      ], {
        PORT: functionPort,
        HOOK_SECRET: hookSecret,
        OTP_MINUTES: otpMinutes,
        DATABASE_ADDRESS: address,
        DATABASE_KEY: secretKey,
      }),
    );

    // One address for everything, as Supabase has it.
    const from = { address: '10.0.0.1' };
    const callAction = actions(await database.connect('authenticator'), tokenSecret);
    gateway = createServer(async (request, response) => {
      const token = request.headers.authorization?.slice(7) ?? request.headers.apikey;
      const action = /^\/rest\/v1\/rpc\/(\w+)$/.exec(request.url)?.[1];
      if (action) {
        const { status, body } = await callAction(action, token, JSON.parse((await readBody(request)) || '{}'));
        response.writeHead(status, { 'Content-Type': 'application/json' });
        return response.end(JSON.stringify(body));
      }
      const headers = { ...request.headers, authorization: `Bearer ${token}`, 'x-test-address': from.address };
      const route = request.url.replace('/auth/v1', '');
      const target = { host: '127.0.0.1', port: authPort, path: route, method: request.method, headers };
      const passed = sendRequest(target, (answer) => {
        response.writeHead(answer.statusCode, answer.headers);
        answer.pipe(response);
      });
      passed.on('error', () => response.writeHead(502).end('{}'));
      request.pipe(passed);
    }).listen(gatewayPort, '127.0.0.1');

    const sms = (route) => fetch(`http://127.0.0.1:${functionPort}${route}`).then((answer) => answer.json());
    await waitFor(() => fetch(`http://127.0.0.1:${authPort}/health`), logs);
    await waitFor(() => sms('/received?mobile=0'), logs);

    return {
      owner,
      superuser,
      logs,
      stop,
      // The last OTP for a number, and how many minutes the message says it is valid: { otp, minutes }.
      received: (phone) => sms(`/received?mobile=${phone}`),
      failSms: (on) => sms(`/fail?on=${on}`),
      comeFrom: (internetAddress) => (from.address = internetAddress),
      // Calls the web API the way the app does.
      call: async (method, route, body, token) => {
        const answer = await fetch(address + route, {
          method,
          headers: {
            'Content-Type': 'application/json',
            apikey: publicKey,
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: body && JSON.stringify(body),
        });
        const text = await answer.text();
        return { status: answer.status, body: text ? JSON.parse(text) : null };
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

// A stand-in for Supabase's web API, for actions only. Like the real one, it checks the token and then works
// with the role and the claims in it.
function actions(client, tokenSecret) {
  let last = Promise.resolve();
  const call = async (name, token, values) => {
    const claims = readToken(token, tokenSecret);
    if (!claims) return { status: 401, body: { message: 'Invalid token' } };
    const named = Object.keys(values).map((key, index) => `"${key}" => $${index + 1}`);
    try {
      await client.query('begin');
      await client.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [
        claims.role,
        JSON.stringify(claims),
      ]);
      const { rows } = await client.query(`select public.${name}(${named}) as result`, Object.values(values));
      await client.query('commit');
      return { status: 200, body: rows[0].result };
    } catch ({ code, message }) {
      await client.query('rollback');
      const status = code !== '42501' ? 400 : claims.role === 'anon' ? 401 : 403;
      return { status, body: { code, message } };
    }
  };
  // One at a time, because they share one connection.
  return (...args) => (last = last.then(() => call(...args)));
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');

function signToken(claims, secret) {
  const now = Math.floor(Date.now() / 1000);
  const text = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iat: now, exp: now + 86_400, ...claims })}`;
  return `${text}.${sign(text, secret)}`;
}

function readToken(token, secret) {
  const [head, body, signature] = token.split('.');
  if (sign(`${head}.${body}`, secret) !== signature) return null;
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  return claims.exp > Date.now() / 1000 ? claims : null;
}

function requiredCharacters(rule) {
  if (rule !== 'letters_digits') throw new Error(`These tests do not know the password rule "${rule}"`);
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  return `${letters}${letters.toUpperCase()}:0123456789`;
}

function denoProgram() {
  const { resolve } = createRequire(import.meta.url);
  return path.join(path.dirname(resolve('deno/package.json')), program('deno'));
}

async function readBody(request) {
  let text = '';
  for await (const part of request) text += part;
  return text;
}

async function waitFor(attempt, logs) {
  for (let tries = 0; tries < 200; tries += 1) {
    try {
      return await attempt();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error(`A program did not start:\n${Object.values(logs).join('\n').slice(-3000)}`);
}

function freePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
