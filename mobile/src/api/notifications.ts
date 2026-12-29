import type { Notice, NoticeSettings } from '../types';
import { action, check } from './action';
import { server } from './supabase';

type Row = {
  id: string;
  kind: Notice['kind'];
  title: string;
  body: string;
  booking_id: string | null;
  conversation_id: string | null;
  read_at: string | null;
  created_at: string;
};
const COLUMNS = 'id, kind, title, body, booking_id, conversation_id, read_at, created_at';
const toNotice = (row: Row): Notice => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  text: row.body,
  bookingId: row.booking_id,
  chatId: row.conversation_id,
  read: row.read_at !== null,
  at: new Date(row.created_at),
});

const PAGE = 30;
export async function loadNotices(before?: Date): Promise<{ notices: Notice[]; more: boolean }> {
  let query = server().from('notifications').select(COLUMNS);
  if (before) query = query.lt('created_at', before.toISOString());
  const { data, error, status } = await query
    .order('created_at', { ascending: false })
    .limit(PAGE + 1)
    .overrideTypes<Row[], { merge: false }>();
  check(error, status);
  return { notices: (data ?? []).slice(0, PAGE).map(toNotice), more: (data?.length ?? 0) > PAGE };
}

// Nothing when it belongs to someone else, for example to the person who used this phone before.
export async function loadNotice(id: string): Promise<Notice | null> {
  const { data, error, status } = await server()
    .from('notifications')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle<Row>();
  check(error, status);
  return data && toNotice(data);
}

export async function countUnread(): Promise<number> {
  const { count, error, status } = await server()
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  check(error, status);
  return count ?? 0;
}

// Without an id, all of them.
export async function markNoticeRead(id?: string): Promise<void> {
  let query = server().from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
  if (id) query = query.eq('id', id);
  const { error, status } = await query;
  check(error, status);
}

export async function loadNoticeSettings(): Promise<NoticeSettings> {
  const { data, error, status } = await server()
    .from('notification_settings')
    .select('bookings, chat')
    .maybeSingle<NoticeSettings>();
  check(error, status);
  return data ?? { bookings: true, chat: true };
}
export async function saveNoticeSettings(profileId: string, settings: NoticeSettings): Promise<void> {
  const table = server().from('notification_settings');
  // The owner of a row can never change, so this is not an "upsert", which would write that too.
  const changed = await table.update(settings).eq('profile_id', profileId).select('profile_id');
  check(changed.error, changed.status);
  if (changed.data?.length) return;
  const { error, status } = await table.insert({ profile_id: profileId, ...settings });
  check(error, status);
}

// The address of this phone for push notifications, once the server knows it.
let phoneToken: string | null = null;
export async function registerPhone(token: string, platform: 'android' | 'ios'): Promise<void> {
  await action('register_push_token', { token, platform });
  phoneToken = token;
}
// The person is logged out on this phone already, so their former access is named here.
export async function forgetPhone(access: string): Promise<void> {
  if (!phoneToken) return;
  const token = phoneToken;
  phoneToken = null;
  await server().from('push_tokens').delete().eq('token', token).setHeader('Authorization', `Bearer ${access}`);
}
