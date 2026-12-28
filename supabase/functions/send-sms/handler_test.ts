// Run with: npx deno test --config supabase/functions/send-sms/deno.json supabase/functions/send-sms
// MSG91 and the database are stand-ins here. No message is sent.
import { Webhook } from 'standardwebhooks';
import { handle, type Settings } from './handler.ts';

const secret = btoa('a-made-up-secret-for-tests-only');
const settings: Settings = {
  hookSecret: `v1,whsec_${secret}`,
  msg91AuthKey: 'test-key',
  msg91TemplateId: 'test-template',
  otpMinutes: 2,
  supabaseUrl: 'http://database.test',
  supabaseSecretKey: 'sb_secret_test',
};

async function run(
  { phone = '919876543210', signWith = secret, limit = json(true), msg91 = json({ type: 'success' }) } = {},
) {
  const body = JSON.stringify({ user: { phone }, sms: { otp: '123456' } });
  const now = new Date();
  const request = new Request('http://function.test', {
    method: 'POST',
    body,
    headers: {
      'webhook-id': 'msg_1',
      'webhook-timestamp': String(Math.floor(now.getTime() / 1000)),
      'webhook-signature': new Webhook(signWith).sign('msg_1', now, body),
    },
  });
  const calls: { url: URL; init: RequestInit }[] = [];
  const logged: string[] = [];
  const realLog = console.error;
  console.error = (...parts) => logged.push(parts.join(' '));
  try {
    const response = await handle(request, settings, (async (url: string | URL, init: RequestInit) => {
      calls.push({ url: new URL(url), init });
      return new URL(url).host === 'database.test' ? limit : msg91;
    }) as typeof fetch);
    return { status: response.status, body: await response.json(), calls, logged: logged.join() };
  } finally {
    console.error = realLog;
  }
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

Deno.test('sends the OTP that Supabase made through MSG91', async () => {
  const { status, body, calls } = await run();
  equal([status, body], [200, {}]);
  equal(calls[0].init.body, '{"phone":"+919876543210"}');
  equal(calls[1].url.origin + calls[1].url.pathname, 'https://control.msg91.com/api/v5/otp');
  equal(Object.fromEntries(calls[1].url.searchParams), {
    template_id: 'test-template',
    mobile: '919876543210',
    otp: '123456',
    otp_expiry: '2',
  });
  equal(new Headers(calls[1].init.headers).get('authkey'), 'test-key');
});

Deno.test('refuses a request that Supabase did not sign', async () => {
  const { status, calls } = await run({ signWith: btoa('some-other-secret-value') });
  equal([status, calls.length], [401, 0]);
});

Deno.test('refuses numbers outside India', async () => {
  const { status, body, calls } = await run({ phone: '14155550123' });
  equal([status, body.error.http_code, calls.length], [200, 422, 0]);
});

Deno.test('sends nothing once the number reached its limit', async () => {
  const { status, body, calls } = await run({ limit: json(false) });
  equal([status, body.error.http_code, calls.length], [200, 429, 1]);
});

Deno.test('sends nothing when the limit cannot be checked', async () => {
  const { status, body, calls } = await run({ limit: json({}, 500) });
  equal([status, body.error.http_code, calls.length], [200, 500, 1]);
});

Deno.test('reports an MSG91 error that arrives as 200 OK, without logging the OTP', async () => {
  const { status, body, logged } = await run({ msg91: json({ type: 'error', message: 'Bad otp 123456' }) });
  equal([status, body.error.http_code], [200, 500]);
  equal([logged.includes('Bad otp'), logged.includes('123456')], [true, false]);
});
