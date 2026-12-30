import { handle } from './handler.ts';

const settings = {
  hookSecret: 'right-secret',
  expoAccessToken: 'expo-access',
  supabaseUrl: 'https://database.invalid',
  supabaseSecretKey: 'sb_secret_test',
};
const job = (id: number) => ({
  id,
  token: `ExponentPushToken[${id}]`,
  title: 'Booking 1000001',
  body: 'Your trip has started.',
  kind: 'booking',
  booking_id: 'b',
  conversation_id: null,
  notification_id: `n${id}`,
});

function equal(seen: unknown, wanted: unknown, what: string) {
  const [a, b] = [JSON.stringify(seen), JSON.stringify(wanted)];
  if (a !== b) throw new Error(`${what}: got ${a}, wanted ${b}`);
}

// A stand-in for the database and for Expo. Nothing leaves the computer.
function world(queue: ReturnType<typeof job>[][], expo: (body: unknown) => Response, open: unknown[] = [], receipts = {}, files: unknown[] = []) {
  const calls: { to: string; body: any; headers: Headers }[] = [];
  const send = (async (input: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    calls.push({ to: input.split('/').pop()!, body, headers: new Headers(init.headers) });
    if (input.endsWith('/take_push_jobs')) return Response.json(queue.shift() ?? []);
    if (input.endsWith('/push_tickets_to_check')) return Response.json(open);
    if (input.endsWith('/files_to_delete')) return Response.json(files);
    if (input.endsWith('/getReceipts')) return Response.json({ data: receipts });
    if (input.endsWith('/push/send')) return expo(body);
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  return { calls, send, to: (name: string) => calls.filter((call) => call.to === name).map(({ body }) => body) };
}
const request = (secret?: string, body = '{}') =>
  new Request('https://function.invalid', {
    method: 'POST', body, headers: secret ? { 'x-push-secret': secret } : {},
  });

Deno.test('only the database may start it', async () => {
  for (const secret of [undefined, '', 'wrong-secret', 'right-secret-and-more']) {
    const { calls, send } = world([[job(1)]], () => Response.json({ data: [] }));
    equal((await handle(request(secret), settings, send)).status, 401, `secret ${secret}`);
    equal(calls.length, 0, 'calls');
  }
});

Deno.test('sends what is in the queue, not what is in the request', async () => {
  const { send, to, calls } = world([[job(1), job(2)]], () =>
    Response.json({ data: [{ status: 'ok', id: 't1' }, { status: 'ok', id: 't2' }] }));
  const forged = JSON.stringify({ to: 'ExponentPushToken[victim]', title: 'Forged' });
  const response = await handle(request('right-secret', forged), settings, send);
  equal(await response.json(), { sent: 2, failed: 0, removed: 0 }, 'result');
  equal(to('send').length, 1, 'one request for both');
  equal(to('send')[0][0], {
    to: 'ExponentPushToken[1]', title: 'Booking 1000001', body: 'Your trip has started.', sound: 'default',
    channelId: 'bookings', data: { notification: 'n1', booking: 'b', chat: null },
  }, 'message');
  equal(to('finish_push_job'), [{ id: 1, ticket: 't1' }, { id: 2, ticket: 't2' }], 'jobs');
  equal(calls.find((call) => call.to === 'send')!.headers.get('authorization'), 'Bearer expo-access', 'access token');
});

Deno.test('forgets a phone that Expo does not know', async () => {
  const { send, to } = world([[job(1)]], () =>
    Response.json({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] }));
  equal(await (await handle(request('right-secret'), settings, send)).json(), { sent: 0, failed: 1, removed: 1 }, 'result');
  equal(to('forget_push_token'), [{ token: 'ExponentPushToken[1]' }], 'removed');
  equal(to('finish_push_job'), [{ id: 1, retry: false }], 'not tried again');
});

Deno.test('forgets a phone whose receipt says the app is gone', async () => {
  const open = [{ ticket: 'a', token: 'A' }, { ticket: 'b', token: 'B' }, { ticket: 'c', token: 'C' }];
  const receipts = { a: { status: 'ok' }, b: { status: 'error', details: { error: 'DeviceNotRegistered' } } };
  const { send, to } = world([], () => Response.json({ data: [] }), open, receipts);
  await handle(request('right-secret'), settings, send);
  equal(to('forget_push_token'), [{ token: 'B' }], 'removed');
});

Deno.test('tries again when Expo refuses the request', async () => {
  const { send, to } = world([[job(1)]], () => new Response('busy', { status: 503 }));
  await handle(request('right-secret'), settings, send);
  equal(to('finish_push_job'), [{ id: 1, retry: true }], 'jobs');
});

Deno.test('does not repeat a message when the answer got lost', async () => {
  const { send, to } = world([[job(1)]], () => {
    throw new TypeError('connection lost');
  });
  await handle(request('right-secret'), settings, send);
  equal(to('finish_push_job'), [{ id: 1, retry: false }], 'jobs');
});

Deno.test('deletes the files of deleted accounts', async () => {
  const files = [
    { bucket_id: 'chat-images', name: 'c/p/1.jpg' }, { bucket_id: 'driver-photos', name: 's/d/2.jpg' },
    { bucket_id: 'chat-images', name: 'c/p/3.jpg' },
  ];
  const { send, to } = world([], () => Response.json({ data: [] }), [], {}, files);
  equal((await handle(request('right-secret'), settings, send)).status, 200, 'status');
  equal(to('chat-images'), [{ prefixes: ['c/p/1.jpg', 'c/p/3.jpg'] }], 'chat images');
  equal(to('driver-photos'), [{ prefixes: ['s/d/2.jpg'] }], 'photos');
});

Deno.test('a problem with files does not stop notifications', async () => {
  const { send, to } = world([[job(1)]], () => Response.json({ data: [{ status: 'ok', id: 't1' }] }));
  const broken = ((input: string, init: RequestInit) => input.endsWith('/files_to_delete')
    ? Promise.resolve(new Response('no', { status: 500 })) : send(input, init)) as typeof fetch;
  equal(await (await handle(request('right-secret'), settings, broken)).json(), { sent: 1, failed: 0, removed: 0 }, 'result');
  equal(to('finish_push_job'), [{ id: 1, ticket: 't1' }], 'jobs');
});

Deno.test('writes no token or secret to the log', async () => {
  const lines: string[] = [];
  const log = console.error;
  console.error = (...values) => void lines.push(values.join(' '));
  try {
    const { send } = world([[job(1)]], () => new Response('ExponentPushToken[1]', { status: 500 }));
    await handle(request('right-secret'), settings, send);
    const broken = (async () => new Response('sb_secret_test', { status: 500 })) as typeof fetch;
    equal((await handle(request('right-secret'), settings, broken)).status, 500, 'status');
  } finally {
    console.error = log;
  }
  equal(lines.some((line) => /Exponent|secret|expo-access/.test(line)), false, lines.join('\n'));
});
