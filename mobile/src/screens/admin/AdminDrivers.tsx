import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { decideDriver, loadAdminDrivers } from '../../api/admin';
import { openChat } from '../../api/chat';
import { toMobileNumber } from '../../auth/rules';
import { Chip } from '../../components/BookingFilters';
import { DriverPhoto } from '../../components/DriverPhoto';
import { FormField } from '../../components/FormField';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { Notice } from '../../components/Notice';
import { PrivatePicture } from '../../components/PrivatePicture';
import { call } from '../../components/ReceivedTrip';
import { SmallButton } from '../../components/SmallButton';
import { useBack } from '../../components/useBack';
import { dateText, momentText } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { useLoad } from '../../data/useLoad';
import { vehicleName } from '../../data/vehicles';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { AdminDriver, ApplicationStatus } from '../../types';

const statuses: { status: ApplicationStatus; label: string }[] = [
  { status: 'pending', label: 'To Check' },
  { status: 'approved', label: 'Approved' },
  { status: 'suspended', label: 'Suspended' },
  { status: 'rejected', label: 'Rejected' },
];
type Decision = { to: ApplicationStatus; title: string; text: string };
const decisions: Record<ApplicationStatus, Decision[]> = {
  pending: [
    { to: 'approved', title: 'Approve', text: 'Do the photos match the name, the licence and the car? They can then take trips.' },
    { to: 'rejected', title: 'Reject', text: 'They can correct their details and send them again.' },
  ],
  approved: [{ to: 'suspended', title: 'Suspend', text: 'They get no new trips, and their open offers end.' }],
  suspended: [{ to: 'approved', title: 'Approve Again', text: 'They can take trips again.' }],
  // They send their papers again first.
  rejected: [],
};

type Props = { me: string; onChat: (chatId: string) => void; onBack: () => void };

// The drivers and their papers. Nobody can offer a price before an admin has checked them here.
export function AdminDrivers({ me, onChat, onBack }: Props) {
  useBack(onBack);
  const [only, setOnly] = useState<ApplicationStatus>('pending');
  // The decision that waits for its reason.
  const [asking, setAsking] = useState<{ id: string; decision: Decision } | null>(null);
  const [note, setNote] = useState('');
  const list = useLoad(() => loadAdminDrivers(only), only);
  const { busy, run } = useAction();
  const close = () => {
    setAsking(null);
    setNote('');
  };
  const decide = (driver: AdminDriver, { to, title, text }: Decision) => {
    if (to !== 'approved' && !note.trim()) return Alert.alert('Enter reason', 'The driver can read it.');
    confirm(`${title}: ${driver.name}?`, text, title, () =>
      void run(
        'Not changed',
        () => decideDriver(driver.id, driver.status, to, note.trim()),
        () => {
          close();
          void list.again();
        },
      ),
    );
  };
  return (
    <>
      <Header title="Drivers" onBack={onBack} />
      <View style={s.chips}>
        {statuses.map(({ status, label }) => (
          <Chip
            key={status}
            label={label}
            on={only === status}
            onPress={() => {
              close();
              setOnly(status);
            }}
          />
        ))}
      </View>
      <Notice
        problem={list.problem}
        loading={!list.data}
        onRetry={() => void list.again()}
        empty={list.data?.length === 0 && (only === 'pending' ? 'No new driver to check' : 'Nobody here')}
      />
      {list.data?.map((driver) => (
        <View key={driver.id} style={[styles.card, s.card]}>
          <View style={s.top}>
            <DriverPhoto path={driver.photo} name={driver.name} />
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{driver.name}</Text>
              <Text style={styles.muted}>
                {driver.trips} {driver.trips === 1 ? 'trip' : 'trips'}, {driver.complaints}{' '}
                {driver.complaints === 1 ? 'complaint' : 'complaints'}
              </Text>
            </View>
          </View>
          <Line label="City" value={driver.city} />
          <Line label="Mobile Number" value={driver.phone ? toMobileNumber(driver.phone) : 'Not known'} />
          <Line label="Licence" value={driver.licence ?? 'Not added'} />
          <Line label="Valid until" value={driver.licenceUntil ? dateText(driver.licenceUntil) : 'Not added'} />
          <Line
            label="Vehicle"
            value={driver.vehicle ? [vehicleName(driver.vehicle), driver.model].filter(Boolean).join(' • ') : 'Not added'}
          />
          <Line label="Number" value={driver.registration ?? 'Not added'} />
          <Line label="Applied" value={momentText(driver.since)} />
          {driver.blocked && <Line label="Account" value="Blocked" />}
          {driver.note && <Line label="Reason" value={driver.note} />}
          <View style={s.papers}>
            <Paper title="Licence" path={driver.licencePhoto} name={driver.name} />
            <Paper title="Car papers (RC)" path={driver.carPhoto} name={driver.name} />
          </View>
          <View style={s.buttons}>
            {driver.phone && (
              <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(driver.phone!)} />
            )}
            {driver.id !== me && (
              <SmallButton
                title="Message"
                icon="ion:chatbubble-ellipses"
                onPress={() => void run('Chat not opened', () => openChat('support', undefined, driver.id), onChat)}
              />
            )}
            {/* The database refuses a decision about oneself too. */}
            {driver.id !== me &&
              decisions[driver.status].map((decision) => (
                <SmallButton
                  key={decision.to}
                  title={decision.title}
                  color={decision.to === 'approved' ? undefined : C.coral}
                  onPress={() => {
                    if (busy) return;
                    setNote('');
                    if (decision.to === 'approved') {
                      setAsking(null);
                      decide(driver, decision);
                    } else setAsking({ id: driver.id, decision });
                  }}
                />
              ))}
          </View>
          {asking?.id === driver.id && (
            <>
              <FormField
                inCard
                label="Reason"
                value={note}
                onChangeText={setNote}
                placeholder="The driver can read this"
                maxLength={500}
              />
              <View style={s.buttons}>
                <SmallButton
                  title={busy ? 'Please wait...' : asking.decision.title}
                  color={C.coral}
                  onPress={() => !busy && decide(driver, asking.decision)}
                />
                <SmallButton title="Close" color={C.raised} onPress={close} />
              </View>
            </>
          )}
        </View>
      ))}
    </>
  );
}

function Paper({ title, path, name }: { title: string; path: string | null; name: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.muted, { marginBottom: 6 }]}>{title}</Text>
      {path ? (
        <PrivatePicture folder="driver-papers" path={path} label={`${title} of ${name}`} style={s.paper} whole />
      ) : (
        <View style={[s.paper, { alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={styles.muted}>No photo</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  name: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  papers: { flexDirection: 'row', gap: 12, marginTop: 14 },
  paper: { width: '100%', height: 120, borderRadius: 14, backgroundColor: C.raised },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
