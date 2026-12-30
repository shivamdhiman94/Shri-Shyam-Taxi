import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { call } from '../components/ReceivedTrip';
import { useBack } from '../components/useBack';
import { privacyPolicy } from '../data/privacyPolicy';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';

export type InfoPage = 'Rules & Regulations' | 'App Tutorials' | 'Payment Methods' | 'Help & Support' | 'Privacy Policy';
const SUPPORT = '8433062980';

// Only what the app really does.
const pages: Record<InfoPage, { title: string; text: string }[]> = {
  'Rules & Regulations': [
    { title: 'Booking', text: 'You can book up to one year ahead, and have 5 open bookings at the same time.' },
    { title: 'Price', text: 'Drivers offer a price for your trip. You choose one of them, and this price stays.' },
    { title: 'Payment', text: 'You pay in the app when the trip has ended. Please do not pay the driver directly.' },
    { title: 'Platform fee', text: '₹40 of each completed trip stay with us, the rest is for the driver. There is no extra charge.' },
    { title: 'Cancelling', text: 'You can cancel until the trip starts. Please tell us the reason.' },
    { title: 'Expired bookings', text: 'A booking without a chosen driver expires at the pickup time.' },
    {
      title: 'Your number',
      text: 'Only the driver you choose gets your name and number, and only until the trip is paid.',
    },
    { title: 'Behaviour', text: 'You can report a driver or a customer in the booking. Our office can warn or block people.' },
  ],
  'App Tutorials': [
    { title: '1. Post a booking', text: 'Tap the plus button, choose the vehicle, enter both places, the date and the time.' },
    { title: '2. Choose a driver', text: 'You get a message for each offer. Open the booking, compare the drivers and choose one.' },
    { title: '3. Your driver', text: 'You both get the number of the other. You can call or chat, and see the progress.' },
    { title: '4. Live location', text: 'When the driver is on the way and shares the location, you can open it on a map.' },
    { title: '5. Pay', text: 'When the trip has ended, open the booking and pay in the app.' },
    {
      title: 'For drivers',
      text: 'Tap "Become a driver" in your profile and send your licence and car papers. When we have checked them, open Find, choose a booking and offer your price.',
    },
  ],
  'Payment Methods': [
    { title: 'In the app', text: 'You pay for a trip only in this app, after the trip has ended.' },
    { title: 'Not directly', text: 'Please do not give the driver money. We cannot help with money that was not paid in the app.' },
    { title: 'Good to know', text: 'We are still setting up the online payment. You see your payments under Transactions.' },
  ],
  'Help & Support': [
    { title: 'Call us', text: SUPPORT },
    { title: 'Write to us', text: 'In the support chat you also find our answers later.' },
  ],
  'Privacy Policy': privacyPolicy,
};

type Props = {
  page: InfoPage;
  // Missing for admins, who are the support themselves.
  onChat?: () => void;
  onBack: () => void;
};

export function InfoScreen({ page, onChat, onBack }: Props) {
  useBack(onBack);
  return (
    <>
      <Header title={page} onBack={onBack} />
      {pages[page].map(({ title, text }) => (
        <View key={title} style={[styles.card, s.card]}>
          <Text style={s.title}>{title}</Text>
          <Text style={[styles.muted, s.text]}>{text}</Text>
        </View>
      ))}
      {page === 'Help & Support' && (
        <>
          <Button title="Call Support" onPress={() => void call(`+91${SUPPORT}`)} />
          {onChat && <Button title="Chat with Support" onPress={onChat} />}
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 12 },
  title: { fontFamily: F.bold, fontSize: 15.5, color: C.text },
  text: { marginTop: 5, lineHeight: 21 },
});
