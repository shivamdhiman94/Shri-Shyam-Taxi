import { handle } from './handler.ts';

function secret(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`The secret ${name} is not set`);
  return value;
}

// Supabase fills in its own address and keys. The project owner sets the other two.
const newKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
const settings = {
  hookSecret: secret('SEND_PUSH_SECRET'),
  expoAccessToken: Deno.env.get('EXPO_ACCESS_TOKEN'),
  supabaseUrl: secret('SUPABASE_URL'),
  supabaseSecretKey: (newKeys && JSON.parse(newKeys).default) || secret('SUPABASE_SERVICE_ROLE_KEY'),
};

Deno.serve((request) => handle(request, settings));
