// Shared by the login tests here and by supabase/test-project.
import { createHmac } from 'node:crypto';

// Prints a line for each check and counts them.
export function checklist() {
  const total = { passed: 0, failed: 0 };
  const check = (name, passed, seen) => {
    total[passed ? 'passed' : 'failed'] += 1;
    console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}`);
    if (!passed) console.log(`       got: ${withoutTokens(seen)}`);
  };
  const crashed = (error) => {
    total.failed += 1;
    console.log(`FAIL Stopped: ${error.stack}`);
  };
  const finish = () => {
    console.log(`\n${total.passed} checks passed, ${total.failed} checks failed`);
    process.exitCode = total.failed || !total.passed ? 1 : 0;
  };
  return { check, crashed, finish };
}

// A login token must not end up on the screen or in a log.
const withoutTokens = (value) =>
  JSON.stringify(value, (key, inner) => (/token|secret|uri|qr_code/.test(key) ? '(hidden)' : inner));

export const claimsOf = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));

// The same token with a changed claim. Its signature no longer fits.
export function forge(token, change) {
  const [head, , signature] = token.split('.');
  const claims = Buffer.from(JSON.stringify({ ...claimsOf(token), ...change })).toString('base64url');
  return [head, claims, signature].join('.');
}

// What an authenticator app does: turns its secret into the code for this moment (RFC 6238).
export function authenticatorCode(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/=+$/, '')]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(step).digest();
  const code = (hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}
