import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadChat, loadMessages, markRead, newDraft, sendMessage, type Draft } from '../api/chat';
import { choosePicture, type Picture } from '../api/files';
import { onChange } from '../api/live';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Notice } from '../components/Notice';
import { PrivatePicture } from '../components/PrivatePicture';
import { useBack } from '../components/useBack';
import { dayText, timeText, toIndianTime } from '../data/bookingRules';
import { useEvery } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { EDGE, styles } from '../theme/styles';
import type { Account, Chat, Message } from '../types';

type Props = { account: Account; chatId: string; onBack: () => void };
type Waiting = { draft: Draft; state: 'sending' | 'failed'; problem?: string };

// One chat. It fills the screen by itself, so it must not stand inside another list.
export function ConversationScreen({ account, chatId, onBack }: Props) {
  const { bottom } = useSafeAreaInsets();
  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [text, setText] = useState('');
  const [picture, setPicture] = useState<Picture | null>(null);
  // What the server does not have yet, in the order it was written.
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [shown, setShown] = useState<string | null>(null);
  const open = useRef(true);
  const loading = useRef(false);
  const again = useRef(false);
  const loaded = useRef(false);
  const readUpTo = useRef('');
  useBack(onBack);

  const load = async (quiet = false) => {
    // What arrives meanwhile is asked for afterwards.
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    if (!quiet) setProblem(null);
    try {
      const [found, page] = await Promise.all([loadChat(chatId), loadMessages(chatId)]);
      if (!open.current) return;
      if (!found) {
        setMessages(null);
        setProblem('You can no longer see this chat.');
        return;
      }
      loaded.current = true;
      setChat(found);
      setProblem(null);
      setOffline(false);
      setMessages((now) => {
        // Older messages that were loaded before stay.
        const [first] = page.messages;
        const older = first ? (now ?? []).filter((one) => one.at < first.at && one.id !== first.id) : [];
        // Too much was written meanwhile: then there is a gap, and the list starts again.
        const joins = !now || page.messages.some((one) => now.some(({ id }) => id === one.id));
        if (!now || !joins) setMore(page.more);
        return joins ? [...older, ...page.messages] : page.messages;
      });
      const arrived = new Set(page.messages.map(({ clientId }) => clientId));
      setWaiting((now) => now.filter(({ draft }) => !arrived.has(draft.clientId)));
      const last = page.messages.filter(({ senderId }) => senderId !== account.id).at(-1);
      if (last && last.id !== readUpTo.current) {
        readUpTo.current = last.id;
        markRead(chatId).catch(() => (readUpTo.current = ''));
      }
    } catch (error) {
      if (!open.current) return;
      setOffline(true);
      if (!loaded.current) setProblem((error as Error).message);
    } finally {
      loading.current = false;
      if (again.current && open.current) {
        again.current = false;
        void load(true);
      }
    }
  };

  useEffect(() => {
    open.current = true;
    void load();
    const ends = [
      onChange('messages', `conversation_id=eq.${chatId}`, () => void load(true)),
      onChange('conversation_reads', `conversation_id=eq.${chatId}`, () => void load(true)),
    ];
    return () => {
      open.current = false;
      ends.forEach((end) => end());
    };
  }, [chatId]);
  useEvery(10, () => void load(true));

  const loadOlder = async () => {
    const first = messages?.[0];
    if (!first || !more || adding) return;
    setAdding(true);
    try {
      const page = await loadMessages(chatId, first.at);
      if (!open.current) return;
      setMessages((now) => [...page.messages, ...(now ?? [])]);
      setMore(page.more);
    } catch (error) {
      if (open.current) Alert.alert('Could not load more', (error as Error).message);
    } finally {
      if (open.current) setAdding(false);
    }
  };

  const send = async (draft: Draft) => {
    const set = (change: Omit<Waiting, 'draft'>) =>
      setWaiting((now) => now.map((one) => (one.draft === draft ? { draft, ...change } : one)));
    set({ state: 'sending' });
    try {
      await sendMessage(chatId, account.id, draft);
      if (open.current) void load(true);
    } catch (error) {
      if (open.current) set({ state: 'failed', problem: (error as Error).message });
    }
  };
  const write = () => {
    if (!text.trim() && !picture) return;
    const draft = newDraft(text, picture);
    setWaiting((now) => [...now, { draft, state: 'sending' }]);
    setText('');
    setPicture(null);
    void send(draft);
  };
  const attach = async () => {
    try {
      const chosen = await choosePicture();
      if (chosen && open.current) setPicture(chosen);
    } catch (error) {
      Alert.alert('Picture not added', (error as Error).message);
    }
  };

  const mine = 'mine';
  const bubbles = [
    ...(messages ?? []).map((message) => ({
      key: message.id,
      message,
      side: message.senderId === account.id ? mine : 'theirs',
    })),
    ...waiting.map((one) => ({ key: one.draft.clientId, waiting: one, side: mine })),
  ].reverse();
  const dayOf = (at: Date) => toIndianTime(at).date;

  return (
    <View style={{ flex: 1, paddingHorizontal: EDGE }}>
      <Header title={chat?.title ?? 'Chat'} onBack={onBack} />
      {chat && chat.booking !== null && <Text style={s.about}>Booking ID:{chat.booking}</Text>}
      {offline && !problem && <Text style={s.offline}>No connection. New messages appear when it is back.</Text>}
      {(problem || !messages) && (
        <View style={{ flex: 1 }}>
          <Notice problem={problem} loading={!messages} onRetry={() => void load()} />
        </View>
      )}
      {!problem && messages && bubbles.length === 0 && (
        <View style={s.empty}>
          <Text style={[styles.muted, { textAlign: 'center' }]}>No messages yet. Write the first one.</Text>
        </View>
      )}
      {!problem && messages && bubbles.length > 0 && (
        <FlatList
          inverted
          data={bubbles}
          keyExtractor={({ key }) => key}
          style={{ flex: 1, marginHorizontal: -6 }}
          contentContainerStyle={{ paddingHorizontal: 6, paddingVertical: 8 }}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void loadOlder()}
          onEndReachedThreshold={0.3}
          ListFooterComponent={adding ? <ActivityIndicator color={C.gold} style={{ margin: 12 }} /> : null}
          renderItem={({ item, index }) => {
            const at = 'message' in item ? item.message.at : item.waiting.draft.at;
            const before = bubbles[index + 1];
            const earlier = before && ('message' in before ? before.message.at : before.waiting.draft.at);
            const own = item.side === mine;
            const body = 'message' in item ? item.message.text : item.waiting.draft.text;
            const failed = 'waiting' in item && item.waiting.state === 'failed';
            return (
              <View>
                {(!earlier || dayOf(earlier) !== dayOf(at)) && <Text style={s.day}>{dayText(dayOf(at))}</Text>}
                <Bubble own={own} onRetry={failed ? () => void send(item.waiting.draft) : undefined}>
                  {!own && 'message' in item && (
                    <Text style={s.sender}>{item.message.sender ?? chat?.title}</Text>
                  )}
                  {'message' in item && item.message.image && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Open photo"
                      onPress={() => setShown(item.message.image)}
                    >
                      <PrivatePicture folder="chat-images" path={item.message.image} label="Photo" style={s.image} />
                    </Pressable>
                  )}
                  {'waiting' in item && item.waiting.draft.picture && (
                    <Image source={{ uri: item.waiting.draft.picture.uri }} style={s.image} />
                  )}
                  {body !== '' && <Text style={[s.message, own && { color: C.ink }]}>{body}</Text>}
                  <View style={s.foot}>
                    <Text style={[s.time, own && { color: C.ink }]}>{timeText(toIndianTime(at).time)}</Text>
                    {own && 'message' in item && (
                      <View
                        accessible
                        accessibilityLabel={chat?.readAt && chat.readAt >= at ? 'Read' : 'Sent'}
                      >
                        <Icon
                          name={chat?.readAt && chat.readAt >= at ? 'check-all' : 'check'}
                          size={15}
                          color={C.ink}
                        />
                      </View>
                    )}
                    {'waiting' in item && !failed && <Text style={[s.time, { color: C.ink }]}>Sending...</Text>}
                  </View>
                </Bubble>
                {'waiting' in item && failed && (
                  <Text style={s.failed}>Not sent: {item.waiting.problem} Tap the message to try again.</Text>
                )}
              </View>
            );
          }}
        />
      )}

      {chat && !problem && !chat.open && (
        <Text style={[styles.muted, s.closed, { paddingBottom: 16 + bottom }]}>
          This chat is closed. For questions, please write to support.
        </Text>
      )}
      {chat?.open && !problem && (
        <View style={{ paddingBottom: 12 + bottom }}>
          {picture && (
            <View style={s.preview}>
              <Image source={{ uri: picture.uri }} style={s.small} accessibilityLabel="Chosen photo" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
                hitSlop={12}
                onPress={() => setPicture(null)}
              >
                <Icon name="ion:close-circle" size={26} color={C.coral} />
              </Pressable>
            </View>
          )}
          <View style={s.write}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add photo"
              style={[styles.card, styles.round, s.send]}
              onPress={() => void attach()}
            >
              <Icon name="image-outline" size={24} color={C.text} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              maxLength={2000}
              placeholder="Type a message..."
              placeholderTextColor={C.muted}
              accessibilityLabel="Type a message"
              style={[styles.card, s.input]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              style={[styles.round, s.send, { backgroundColor: C.gold }]}
              onPress={write}
            >
              <Icon name="ion:send" size={20} color={C.ink} />
            </Pressable>
          </View>
        </View>
      )}
      {shown && (
        <Modal transparent animationType="fade" onRequestClose={() => setShown(null)}>
          <Pressable accessibilityLabel="Close photo" style={s.full} onPress={() => setShown(null)}>
            <PrivatePicture folder="chat-images" path={shown} label="Photo" style={s.whole} whole />
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

// A message that was not sent can be tapped.
function Bubble({ own, onRetry, children }: { own: boolean; onRetry?: () => void; children: ReactNode }) {
  const style = [styles.card, s.bubble, own && s.mine];
  if (!onRetry) return <View style={style}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Not sent. Tap to try again"
      onPress={onRetry}
      style={style}
    >
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  about: { fontFamily: F.medium, fontSize: 13, color: C.muted, marginBottom: 6, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  offline: { fontFamily: F.medium, fontSize: 13, color: C.coral, textAlign: 'center', marginBottom: 6 },
  empty: { flex: 1, justifyContent: 'center' },
  day: { fontFamily: F.medium, fontSize: 12.5, color: C.muted, textAlign: 'center', marginTop: 14, marginBottom: 4 },
  bubble: { alignSelf: 'flex-start', maxWidth: '86%', padding: 14, paddingHorizontal: 18, paddingBottom: 10, marginTop: 10, backgroundColor: C.raised },
  mine: { alignSelf: 'flex-end', backgroundColor: C.gold },
  sender: { fontFamily: F.semi, fontSize: 12.5, color: C.gold, marginBottom: 4 },
  message: { fontFamily: F.regular, fontSize: 15, color: C.text },
  image: { width: 200, height: 200, borderRadius: 12, marginBottom: 6, backgroundColor: C.raised },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 5, marginTop: 4 },
  time: { fontFamily: F.regular, fontSize: 11.5, color: C.muted },
  failed: { fontFamily: F.regular, fontSize: 12, color: C.coral, textAlign: 'right', marginTop: 4 },
  closed: { textAlign: 'center', paddingTop: 14 },
  preview: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8 },
  small: { width: 72, height: 72, borderRadius: 12 },
  write: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 10 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    maxHeight: 130,
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 13,
    fontFamily: F.regular,
    fontSize: 15,
    color: C.text,
  },
  send: { width: 50, height: 50 },
  full: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.9)', justifyContent: 'center' },
  whole: { width: '100%', height: '85%' },
});
