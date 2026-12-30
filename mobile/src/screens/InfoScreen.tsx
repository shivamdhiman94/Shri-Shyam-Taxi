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
    { title: 'Fare', text: 'Our office sets the fare when it confirms your booking. You see it in the app before the trip.' },
    { title: 'Cancelling', text: 'You can cancel until the trip starts. Please tell us the reason.' },
    { title: 'Expired bookings', text: 'A booking that was not confirmed before the pickup time expires.' },
    {
      title: 'Your number',
      text: 'The supplier and the driver of your trip see your name and number only while the booking is open.',
    },
  ],
  'App Tutorials': [
    { title: '1. Post a booking', text: 'Tap the plus button, choose the vehicle, enter both places, the date and the time.' },
    { title: '2. Wait for the confirmation', text: 'Our office checks the booking and sets the fare. You get a notification.' },
    { title: '3. Your driver', text: 'Open the booking to see the driver, the vehicle and the progress. You can call or chat.' },
    { title: '4. Live location', text: 'When the driver is on the way and shares the location, you can open it on a map.' },
    { title: '5. Pay', text: 'Pay the driver in cash or by UPI.' },
    { title: 'For suppliers', text: 'Add your drivers and vehicles in your profile. Assigned trips are under Booking Received.' },
  ],
  'Payment Methods': [
    { title: 'Cash', text: 'Pay the driver or the supplier of your trip.' },
    { title: 'UPI', text: 'Pay the driver or the supplier directly from your UPI app.' },
    { title: 'Good to know', text: 'This app does not take payments itself. When our office has recorded your payment, you see it under Transactions.' },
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
