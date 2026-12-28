import { handle } from './handler.ts';

function secret(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`The secret ${name} is not set`);
  return value;
}

// Supabase fills in its own address and keys. The other three are set by the project owner.
const newKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
const settings = {
  hookSecret: secret('SEND_SMS_HOOK_SECRET'),
  msg91AuthKey: secret('MSG91_AUTH_KEY'),
  msg91TemplateId: secret('MSG91_TEMPLATE_ID'),
  otpMinutes: 2, // Same as auth.sms.otp_expiry in config.jsonc.
  supabaseUrl: secret('SUPABASE_URL'),
  supabaseSecretKey: (newKeys && JSON.parse(newKeys).default) || secret('SUPABASE_SERVICE_ROLE_KEY'),
};

Deno.serve((request) => handle(request, settings));
