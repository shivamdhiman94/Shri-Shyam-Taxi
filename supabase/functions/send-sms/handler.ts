import { Webhook } from 'standardwebhooks';

export type Settings = {
  hookSecret: string;
  msg91AuthKey: string;
  msg91TemplateId: string;
  otpMinutes: number;
  supabaseUrl: string;
  supabaseSecretKey: string;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
// Supabase Auth passes an error on only when the answer itself is "200 OK" with the error inside.
const refuse = (http_code: number, message: string) => json(200, { error: { http_code, message } });

// Supabase Auth calls this with every OTP it makes, and waits at most 5 seconds.
// The OTP must never be logged.
export async function handle(request: Request, settings: Settings, send: typeof fetch = fetch) {
  let phone: string;
  let otp: string;
  try {
    // Only Supabase Auth knows the secret, so nobody else can send messages through this address.
    const webhook = new Webhook(settings.hookSecret.replace('v1,whsec_', ''));
    const data = webhook.verify(await request.text(), Object.fromEntries(request.headers)) as {
      user: { phone: string };
      sms: { otp: string; phone?: string };
    };
    phone = (data.sms.phone || data.user.phone).replace(/\D/g, '');
    otp = data.sms.otp;
  } catch {
    return json(401, { error: { http_code: 401, message: 'Invalid signature' } });
  }

  // Messages abroad cost much more and are a common target of fraud.
  if (!/^91[6-9]\d{9}$/.test(phone)) return refuse(422, 'Only Indian mobile numbers are supported');

  try {
    if (!(await allowed(phone, settings, send))) {
      return refuse(429, 'Too many OTP requests for this number');
    }
    await sendOtp(phone, otp, settings, send);
    return json(200, {});
  } catch (error) {
    console.error('OTP not sent:', error instanceof Error ? error.message : 'unknown error');
    return refuse(500, 'The OTP could not be sent');
  }
}

async function allowed(phone: string, settings: Settings, send: typeof fetch): Promise<boolean> {
  const key = settings.supabaseSecretKey;
  const response = await send(`${settings.supabaseUrl}/rest/v1/rpc/allow_otp_message`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      // The older kind of key is a token and is also needed here. The newer kind is not one.
      ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({ phone: `+${phone}` }),
    signal: AbortSignal.timeout(1500),
  });
  if (!response.ok) throw new Error(`limit check answered ${response.status}`);
  return (await response.json()) === true;
}

async function sendOtp(phone: string, otp: string, settings: Settings, send: typeof fetch) {
  const url = new URL('https://control.msg91.com/api/v5/otp');
  url.search = new URLSearchParams({
    template_id: settings.msg91TemplateId,
    mobile: phone,
    otp,
    otp_expiry: String(settings.otpMinutes),
  }).toString();
  const response = await send(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', authkey: settings.msg91AuthKey },
    body: '{}',
    signal: AbortSignal.timeout(3000),
  });
  // MSG91 can answer "200 OK" and still report an error in the body.
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.type !== 'success') {
    throw new Error(`MSG91 answered ${response.status}: ${String(result.message ?? '').replaceAll(otp, '***')}`);
  }
}
