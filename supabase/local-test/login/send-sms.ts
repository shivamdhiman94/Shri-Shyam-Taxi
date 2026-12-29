// Runs our real send-sms function with a stand-in for MSG91 that only remembers each OTP. No SMS is sent.
import { handle } from '../../functions/send-sms/handler.ts';

const setting = (name: string) => Deno.env.get(name)!;
const received = new Map<string, { otp: string; minutes: number }>();
let failing = false;

const send = (async (address: string | URL, init: RequestInit) => {
  const url = new URL(address);
  if (url.host !== 'control.msg91.com') return fetch(url, init);
  if (failing) return Response.json({ type: 'error', message: 'A failure made on purpose' });
  const { mobile, otp, otp_expiry } = Object.fromEntries(url.searchParams);
  received.set(mobile, { otp, minutes: Number(otp_expiry) });
  return Response.json({ type: 'success' });
}) as typeof fetch;

Deno.serve({ port: Number(setting('PORT')), hostname: '127.0.0.1' }, (request) => {
  const { pathname, searchParams } = new URL(request.url);
  if (pathname === '/received') return Response.json(received.get(searchParams.get('mobile')!) ?? null);
  if (pathname === '/fail') return Response.json((failing = searchParams.get('on') === 'true'));
  return handle(
    request,
    {
      hookSecret: setting('HOOK_SECRET'),
      msg91AuthKey: 'test-key',
      msg91TemplateId: 'test-template',
      otpMinutes: Number(setting('OTP_MINUTES')),
      supabaseUrl: setting('DATABASE_ADDRESS'),
      supabaseSecretKey: setting('DATABASE_KEY'),
    },
    send,
  );
});
