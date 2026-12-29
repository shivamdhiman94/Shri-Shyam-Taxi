import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Segment } from '../components/Segment';
import { useBack } from '../components/useBack';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Chat, ChatTab } from '../types';

type Props = {
  chats: Chat[];
  chatTab: ChatTab;
  setChatTab: (tab: ChatTab) => void;
  sent: Record<string, string[]>;
  onSend: (chatId: string, text: string) => void;
};

const tabs: ChatTab[] = ['Posted', 'Received'];

// Demo chat: messages stay on this phone and are not sent to anyone.
export function ChatScreen({ chats, chatTab, setChatTab, sent, onSend }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = chats.find((chat) => chat.id === openId);
  if (open) {
    return (
      <Conversation
        chat={open}
        sent={sent[open.id] ?? []}
        onSend={(text) => onSend(open.id, text)}
        onBack={() => setOpenId(null)}
      />
    );
  }

  return (
    <>
      <Header title="Chats" />
      <Segment options={tabs} value={chatTab} onChange={setChatTab} />
      <View style={[styles.card, s.list]}>
        {chats
          .filter((chat) => chat.tab === chatTab)
          .map((chat, i) => (
            <Pressable
              key={chat.id}
              accessibilityRole="button"
              onPress={() => setOpenId(chat.id)}
              style={[s.chat, i > 0 && s.line]}
            >
              <View style={s.photo}>
                <Image
                  source={chat.photo}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode={chat.id === 'rajesh' ? 'contain' : 'cover'}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>
                  {chat.name}
                </Text>
                <Text style={s.last} numberOfLines={1}>
                  {sent[chat.id]?.at(-1) ?? chat.last}
                </Text>
              </View>
              <View style={s.right}>
                <Text style={s.time}>{chat.time}</Text>
                {chat.unread > 0 && (
                  <View style={[styles.round, s.unread]}>
                    <Text style={s.unreadText}>{chat.unread}</Text>
                  </View>
                )}
              </View>
            </Pressable>
          ))}
      </View>
    </>
  );
}

type ConversationProps = { chat: Chat; sent: string[]; onSend: (text: string) => void; onBack: () => void };

function Conversation({ chat, sent, onSend, onBack }: ConversationProps) {
  const [text, setText] = useState('');
  useBack(onBack);
  const send = () => {
    if (!text.trim()) return;
    onSend(text.trim());
    setText('');
  };
  return (
    <>
      <Header title={chat.name} onBack={onBack} />
      <View style={[styles.card, s.bubble]}>
        <Text style={s.message}>{chat.last}</Text>
      </View>
      {sent.map((message, i) => (
        <View key={i} style={[styles.card, s.bubble, s.mine]}>
          <Text style={[s.message, { color: C.white }]}>{message}</Text>
        </View>
      ))}
      <View style={s.write}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          placeholder="Type a message..."
          placeholderTextColor={C.muted}
          accessibilityLabel="Type a message"
          style={[styles.card, s.input]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          style={[styles.round, s.send]}
          onPress={send}
        >
          <Icon name="ion:send" size={20} color={C.white} />
        </Pressable>
      </View>
      <Text style={s.note}>Demo only — messages are not sent to another user.</Text>
    </>
  );
}

const s = StyleSheet.create({
  list: { marginHorizontal: -8, paddingHorizontal: 12 },
  chat: { flexDirection: 'row', alignItems: 'center', height: 92, gap: 16 },
  line: { borderTopWidth: 1, borderTopColor: C.border },
  photo: { width: 58, height: 58, borderRadius: 29, overflow: 'hidden', backgroundColor: '#DCDADF' },
  name: { fontFamily: F.semi, fontSize: 16.5, color: C.text },
  last: { fontFamily: F.regular, fontSize: 15, color: '#33395F', marginTop: 5 },
  right: { alignSelf: 'stretch', alignItems: 'flex-end', paddingTop: 22, gap: 8 },
  time: { fontFamily: F.regular, fontSize: 12.5, color: C.text },
  unread: { width: 23, height: 23, backgroundColor: '#FB5607' },
  unreadText: { fontFamily: F.semi, fontSize: 12, color: C.white },
  bubble: { alignSelf: 'flex-start', maxWidth: '86%', padding: 13, marginTop: 10 },
  mine: { alignSelf: 'flex-end', backgroundColor: C.orange },
  message: { fontFamily: F.regular, fontSize: 15, color: C.text },
  write: { flexDirection: 'row', gap: 10, marginTop: 20 },
  input: { flex: 1, height: 50, paddingHorizontal: 16, fontFamily: F.regular, fontSize: 15, color: C.text },
  send: { width: 50, height: 50, backgroundColor: C.plus },
  note: { fontFamily: F.regular, fontSize: 12, color: C.muted, textAlign: 'center', marginTop: 14 },
});
