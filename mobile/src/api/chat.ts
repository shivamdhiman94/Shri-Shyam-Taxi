import type { Booking, Chat, ChatKind, Message } from '../types';
import { action, check, newId } from './action';
import { uploadPicture, type Picture } from './files';
import { AppProblem, NO_CONNECTION, server } from './supabase';

type ChatRow = {
  id: string;
  kind: ChatKind;
  booking_id: string | null;
  booking_number: number | null;
  title: string | null;
  received: boolean;
  last_body: string | null;
  last_is_image: boolean | null;
  last_is_mine: boolean | null;
  last_at: string | null;
  unread: number;
  is_open: boolean;
  others_read_at: string | null;
};
const toChat = (row: ChatRow): Chat => ({
  id: row.id,
  kind: row.kind,
  booking: row.booking_number,
  title: row.title ?? 'Chat',
  received: row.received,
  last: row.last_body || (row.last_is_image ? 'Photo' : ''),
  lastIsMine: Boolean(row.last_is_mine),
  at: row.last_at ? new Date(row.last_at) : null,
  unread: row.unread,
  open: row.is_open,
  readAt: row.others_read_at ? new Date(row.others_read_at) : null,
});

const CHATS = 30;
export async function loadChats(before?: Date): Promise<{ chats: Chat[]; more: boolean }> {
  const rows = await action<ChatRow[]>('my_chats', { size: CHATS + 1, before: before?.toISOString() ?? null });
  return { chats: rows.slice(0, CHATS).map(toChat), more: rows.length > CHATS };
}
export async function loadChat(id: string): Promise<Chat | null> {
  const [row] = await action<ChatRow[]>('my_chats', { conversation_id: id });
  return row ? toChat(row) : null;
}

// "personId" is a person for an admin and a driver for a supplier.
export async function openChat(kind: ChatKind, bookingId?: string, personId?: string): Promise<string> {
  return action<string>('open_chat', { kind, booking_id: bookingId ?? null, person_id: personId ?? null });
}
// The chat about a booking: with the driver, with the supplier while the driver cannot read it, and with support while
// nobody has the booking.
export async function openBookingChat(booking: Booking, side: 'customer' | 'supplier' | 'driver'): Promise<string> {
  if (!['assigned', 'on_trip'].includes(booking.status)) return openChat('support');
  if (side === 'supplier') return openChat('customer_supplier', booking.id);
  if (side === 'driver') return openChat('customer_driver', booking.id);
  try {
    if (booking.driver) return await openChat('customer_driver', booking.id);
  } catch (error) {
    if (!(error instanceof AppProblem) || error.message === NO_CONNECTION) throw error;
  }
  return openChat('customer_supplier', booking.id);
}
export const markRead = (id: string) => action('mark_chat_read', { conversation_id: id });

type MessageRow = {
  id: string;
  sender_id: string | null;
  body: string;
  image_path: string | null;
  created_at: string;
  client_id: string;
  profiles: { full_name: string | null } | null;
};
// Only admins get the name: the app of everyone else may not read other profiles.
const MESSAGE = 'id, sender_id, body, image_path, created_at, client_id, profiles(full_name)';
const MESSAGES = 30;

// The newest messages, or those before the oldest one that is shown. In the order they were written.
export async function loadMessages(chatId: string, before?: Date): Promise<{ messages: Message[]; more: boolean }> {
  let query = server().from('messages').select(MESSAGE).eq('conversation_id', chatId);
  if (before) query = query.lt('created_at', before.toISOString());
  const { data, error, status } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(MESSAGES + 1)
    .overrideTypes<MessageRow[], { merge: false }>();
  check(error, status);
  const rows = data ?? [];
  return {
    messages: rows
      .slice(0, MESSAGES)
      .reverse()
      .map((row) => ({
        id: row.id,
        clientId: row.client_id,
        senderId: row.sender_id,
        sender: row.profiles?.full_name ?? null,
        text: row.body,
        image: row.image_path,
        at: new Date(row.created_at),
        state: 'sent' as const,
      })),
    more: rows.length > MESSAGES,
  };
}

// A message that is not on the server yet. It keeps its id, and its picture once that is there, so trying again never
// sends it twice.
export type Draft = { clientId: string; text: string; picture: Picture | null; image: string | null; at: Date };
export const newDraft = (text: string, picture: Picture | null): Draft => ({
  clientId: newId(),
  text: text.trim(),
  picture,
  image: null,
  at: new Date(),
});

export async function sendMessage(chatId: string, me: string, draft: Draft): Promise<void> {
  if (draft.picture && !draft.image) {
    draft.image = await uploadPicture('chat-images', `${chatId}/${me}`, draft.picture);
  }
  const { error, status } = await server()
    .from('messages')
    .insert({ conversation_id: chatId, body: draft.text, client_id: draft.clientId, image_path: draft.image });
  // An earlier try arrived.
  if (error?.code === '23505') return;
  if (error?.code === '42501') throw new AppProblem('This chat is closed.');
  check(error, status);
}
