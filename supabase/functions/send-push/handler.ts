export type Settings = {
  hookSecret: string;
  // Needed once "enhanced security for push" is on in the Expo account, so that nobody else can send.
  expoAccessToken?: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
};

type Job = {
  id: number;
  token: string;
  title: string;
  body: string;
  kind: string;
  booking_id: string | null;
  conversation_id: string | null;
  notification_id: string;
};
type Ticket = { status: 'ok'; id: string } | { status: 'error'; details?: { error?: string } };

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Expo refused the whole request, so nothing of it was sent.
class Refused extends Error {}

// Compares without telling by its speed how much was right.
async function isSame(one: string, two: string): Promise<boolean> {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(one), digest(two)]);
  return a.reduce((different, byte, i) => different | (byte ^ b[i]), 0) === 0;
}

// The database calls this after it wrote a notification. What to send comes from the queue in the database and never
// from the request, so even someone who knew the secret could not send a text of their own.
export async function handle(request: Request, settings: Settings, send: typeof fetch = fetch) {
  const given = request.headers.get('x-push-secret') ?? '';
  if (request.method !== 'POST' || !(await isSame(given, settings.hookSecret))) {
    return answer(401, { error: 'Not allowed' });
  }

  const headers = () => {
    const key = settings.supabaseSecretKey;
    return {
      'Content-Type': 'application/json',
      apikey: key,
      // The older kind of key is a token and is also needed here. The newer kind is not one.
      ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
    };
  };
  const database = async (action: string, values: unknown = {}) => {
    const response = await send(`${settings.supabaseUrl}/rest/v1/rpc/${action}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(values),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`${action} answered ${response.status}`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
  const expo = async (path: string, body: unknown) => {
    const response = await send(`https://exp.host/--/api/v2/push/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(settings.expoAccessToken ? { Authorization: `Bearer ${settings.expoAccessToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Refused(`Expo answered ${response.status}`);
    return (await response.json()).data;
  };

  // Photos and chat images of deleted accounts. A file that could not be deleted stays on the list of the database.
  const deleteFiles = async () => {
    const files: { bucket_id: string; name: string }[] = await database('files_to_delete', { size: 100 });
    for (const bucket of new Set(files.map((file) => file.bucket_id))) {
      const response = await send(`${settings.supabaseUrl}/storage/v1/object/${bucket}`, {
        method: 'DELETE',
        headers: headers(),
        body: JSON.stringify({ prefixes: files.filter((file) => file.bucket_id === bucket).map(({ name }) => name) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`deleting files answered ${response.status}`);
    }
  };

  const result = { sent: 0, failed: 0, removed: 0 };
  const remove = async (token: string) => {
    await database('forget_push_token', { token });
    result.removed += 1;
  };

  try {
    // At most 5 rounds of 100, which is what Expo takes at once.
    for (let round = 0; round < 5; round += 1) {
      const jobs: Job[] = await database('take_push_jobs', { size: 100 });
      if (jobs.length === 0) break;
      let tickets: Ticket[] | null = null;
      // Without an answer nobody knows whether it was sent. Then it is not repeated.
      let refused = false;
      try {
        tickets = await expo(
          'send',
          jobs.map((job) => ({
            to: job.token,
            title: job.title,
            body: job.body,
            sound: 'default',
            channelId: job.kind === 'chat' ? 'chat' : 'bookings',
            // Only ids. The app asks the server again whether the person may see them.
            data: { notification: job.notification_id, booking: job.booking_id, chat: job.conversation_id },
          })),
        );
      } catch (error) {
        refused = error instanceof Refused;
        console.error('Not sent:', error instanceof Error ? error.message : 'unknown error');
      }
      for (const [i, job] of jobs.entries()) {
        const ticket = tickets?.[i];
        if (ticket?.status === 'ok') {
          await database('finish_push_job', { id: job.id, ticket: ticket.id });
          result.sent += 1;
          continue;
        }
        result.failed += 1;
        const reason = ticket?.details?.error;
        await database('finish_push_job', { id: job.id, retry: refused || reason === 'MessageRateExceeded' });
        if (reason === 'DeviceNotRegistered') await remove(job.token);
      }
      if (!tickets) break;
    }

    // Phones where the app was removed show up only later.
    const open: { ticket: string; token: string }[] = await database('push_tickets_to_check');
    if (open.length > 0) {
      const receipts: Record<string, Ticket> = await expo('getReceipts', { ids: open.map(({ ticket }) => ticket) });
      const gone = open.filter(({ ticket }) => {
        const receipt = receipts[ticket];
        return receipt?.status === 'error' && receipt.details?.error === 'DeviceNotRegistered';
      });
      for (const token of new Set(gone.map((one) => one.token))) await remove(token);
    }
    // Last, and on its own: a problem with a file never stops a notification.
    await deleteFiles().catch((error) =>
      console.error('Files not deleted:', error instanceof Error ? error.message : 'unknown error'));
    return answer(200, result);
  } catch (error) {
    // Never the tokens or the key.
    console.error('Push stopped:', error instanceof Error ? error.message : 'unknown error');
    return answer(500, { error: 'Not finished' });
  }
}
