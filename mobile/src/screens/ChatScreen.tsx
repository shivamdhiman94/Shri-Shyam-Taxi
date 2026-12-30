import { useEffect } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadChats, openChat } from '../api/chat';
import { onChange } from '../api/live';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Notice } from '../components/Notice';
import { Segment } from '../components/Segment';
import { shortMoment } from '../data/bookingRules';
import { useAction } from '../data/useAction';
import { useEvery, usePages } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Chat, ChatTab, Role } from '../types';

type Props = {
  role: Role;
  chatTab: ChatTab;
  setChatTab: (tab: ChatTab) => void;
  onOpen: (chatId: string) => void;
};

const tabs: ChatTab[] = ['Posted', 'Received'];

// "Posted" holds the chats about the person's own bookings and their support chat, "Received" those that others began.
export function ChatScreen({ role, chatTab, setChatTab, onOpen }: Props) {
  const list = usePages(async (last?: Chat) => {
    const { chats, more } = await loadChats(last?.at ?? undefined);
    return { items: chats, more };
  });
  const { busy, run } = useAction();
  useEffect(() => onChange('messages', undefined, () => void list.again(true)), []);
  useEvery(20, () => void list.again(true));

  const shown = list.items?.filter((chat) => chat.received === (chatTab === 'Received'));
  const hasSupport = list.items?.some((chat) => chat.kind === 'support');
  // Admins are the support themselves.
  const support = () => void run('Chat not opened', () => openChat('support'), onOpen);
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };

  return (
    <>
      <Header title="Chats" />
      {role !== 'customer' && <Segment options={tabs} value={chatTab} onChange={setChatTab} />}
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={shown?.length === 0 && 'No chats yet'}
      />
      {shown && shown.length > 0 && <ChatList chats={shown} onOpen={onOpen} />}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
      {list.items && !hasSupport && chatTab === 'Posted' && role !== 'admin' && (
        <Button title={busy ? 'Opening...' : 'Chat with Support'} onPress={support} />
      )}
    </>
  );
}

export function ChatList({ chats, onOpen }: { chats: Chat[]; onOpen: (chatId: string) => void }) {
  return (
    <View style={[styles.card, s.list]}>
      {chats.map((chat, i) => (
        <Pressable
          key={chat.id}
          accessibilityRole="button"
          accessibilityLabel={`${chat.title}, ${chat.unread} unread`}
          onPress={() => onOpen(chat.id)}
          style={[s.chat, i > 0 && s.line]}
        >
          <View style={s.photo}>
            {chat.kind === 'support' && !chat.received ? (
              <Image source={require('../../assets/app/logo-badge.png')} style={s.fill} resizeMode="cover" />
            ) : chat.kind === 'customer_driver' && !chat.received ? (
              <Image source={require('../../assets/app/car-right.png')} style={s.fill} resizeMode="contain" />
            ) : (
              <Icon name="account" size={36} color={C.text} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>
              {chat.title}
            </Text>
            <Text style={s.last} numberOfLines={1}>
              {chat.lastIsMine ? 'You: ' : ''}
              {chat.last}
            </Text>
            {chat.booking !== null && <Text style={s.booking}>ID:{chat.booking}</Text>}
          </View>
          <View style={s.right}>
            {chat.at && <Text style={s.time}>{shortMoment(chat.at)}</Text>}
            {chat.unread > 0 && (
              <View style={[styles.round, s.unread]}>
                <Text style={s.unreadText}>{Math.min(chat.unread, 99)}</Text>
              </View>
            )}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  list: { backgroundColor: 'transparent' },
  chat: { flexDirection: 'row', alignItems: 'center', minHeight: 92, paddingVertical: 14, gap: 14 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  photo: {
    width: 58,
    height: 58,
    borderRadius: 29,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.raised,
  },
  fill: { width: '100%', height: '100%' },
  name: { fontFamily: F.semi, fontSize: 16, color: C.text },
  last: { fontFamily: F.regular, fontSize: 14, color: C.muted, marginTop: 4 },
  booking: { fontFamily: F.regular, fontSize: 12.5, color: C.muted, marginTop: 3 },
  right: { alignSelf: 'stretch', alignItems: 'flex-end', paddingTop: 10, gap: 8 },
  time: { fontFamily: F.regular, fontSize: 12.5, color: C.muted },
  unread: { minWidth: 23, height: 23, paddingHorizontal: 4, backgroundColor: C.gold },
  unreadText: { fontFamily: F.semi, fontSize: 12, color: C.ink },
});
