import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Header } from '../components/Header';
import { styles } from '../theme/styles';

type Props = {
  chatText: string;
  setChatText: (text: string) => void;
  messages: string[];
  setMessages: (messages: string[]) => void;
};

// Demo chat: messages stay on this phone and are not sent to anyone.
export function ChatScreen({ chatText, setChatText, messages, setMessages }: Props) {
  return (
    <>
      <Header title="Chats" />
      <View style={styles.chatCard}>
        <View style={styles.avatar}>
          <Text>🚕</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>Shri Shyam Taxi Support</Text>
          <Text style={styles.muted}>Tap to view demo conversation</Text>
        </View>
        <Text style={styles.orangeText}>›</Text>
      </View>
      <Text style={styles.sectionTitle}>Conversation preview</Text>
      {messages.map((m, i) => (
        <View key={i} style={styles.messageBubble}>
          <Text style={styles.messageText}>{m}</Text>
        </View>
      ))}
      <View style={styles.chatInputRow}>
        <TextInput
          value={chatText}
          onChangeText={setChatText}
          placeholder="Type a message..."
          style={[styles.input, { flex: 1, marginBottom: 0 }]}
        />
        <TouchableOpacity
          style={styles.sendButton}
          onPress={() => {
            if (chatText.trim()) {
              setMessages([...messages, chatText.trim()]);
              setChatText('');
            }
          }}
        >
          <Text style={{ color: '#fff', fontWeight: '700' }}>➤</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.smallMuted}>Demo only — messages are not sent to another user.</Text>
    </>
  );
}
