import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { choosePicture, uploadPicture, type Picture } from '../api/files';
import { applyAsDriver, changeMyPhoto, loadDriverAccount } from '../api/market';
import { Button } from '../components/Button';
import { ChooseVehicle } from '../components/ChooseVehicle';
import { DateTimeField } from '../components/DateTimeField';
import { DriverPhoto } from '../components/DriverPhoto';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { Line } from '../components/Line';
import { Notice } from '../components/Notice';
import { PrivatePicture } from '../components/PrivatePicture';
import { SmallButton } from '../components/SmallButton';
import { useBack } from '../components/useBack';
import { dateText } from '../data/bookingRules';
import { confirm, useAction } from '../data/useAction';
import { useLoad } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, ApplicationStatus, DriverAccount, DriverForm } from '../types';

type Props = {
  account: Account;
  // The application was sent, so the person may have another role now.
  onSent: () => void;
  onBack: () => void;
};

const messages: Record<ApplicationStatus, { icon: IconName; title: string; text: string }> = {
  pending: {
    icon: 'clock-time-four',
    title: 'We are checking your papers',
    text: 'You get a message when we are done. You can still correct your details.',
  },
  approved: { icon: 'check-decagram', title: 'You are a driver', text: 'You can offer a price for open bookings.' },
  rejected: {
    icon: 'close-circle',
    title: 'We could not accept your papers',
    text: 'Please correct your details and send them again.',
  },
  suspended: {
    icon: 'close-circle',
    title: 'Your driver account is suspended',
    text: 'Please contact support: 8433062980',
  },
};

// The licence and the car of a driver: the application, and later the page to change them.
export function DriverAccountScreen({ account, onSent, onBack }: Props) {
  const saved = useLoad(() => loadDriverAccount(account.id), account.application?.status);
  const [editing, setEditing] = useState(false);
  const { busy, run } = useAction();
  const status = account.application?.status;
  const message = status && messages[status];
  const title = status === 'approved' ? 'My Car & Licence' : 'Become a Driver';

  if (saved.problem || (saved.data === null && saved.loading)) {
    return (
      <>
        <Back onBack={onBack} />
        <Header title={title} onBack={onBack} />
        <Notice problem={saved.problem} loading onRetry={() => void saved.again()} />
      </>
    );
  }
  const own = saved.data;
  const canEdit = status !== 'suspended' && (status !== 'approved' || editing);
  const photo = () =>
    void run('Photo not saved', () => changeMyPhoto(account.id, own!.driverId), (changed) => {
      if (changed) void saved.again(true);
    });
  return (
    <>
      {!canEdit && <Back onBack={onBack} />}
      {!canEdit && <Header title={title} onBack={onBack} />}
      {canEdit && (
        <Form
          key={status ?? 'new'}
          account={account}
          saved={own}
          title={title}
          onSent={() => {
            setEditing(false);
            onSent();
          }}
          onBack={editing ? () => setEditing(false) : onBack}
        >
          {message && status !== 'approved' && <Message {...message} note={account.application?.note} />}
        </Form>
      )}
      {!canEdit && message && <Message {...message} note={account.application?.note} />}
      {!canEdit && status === 'approved' && own && (
        <>
          <View style={[styles.card, s.card]}>
            <View style={s.row}>
              <DriverPhoto path={own.photo} name={own.name} />
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{own.name}</Text>
                <Text style={styles.muted}>
                  {own.photo ? 'Customers see this photo.' : 'Add your photo. Customers like to see who drives.'}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', marginTop: 14 }}>
              <SmallButton title={busy ? 'Please wait...' : own.photo ? 'Change Photo' : 'Add Photo'} icon="camera" onPress={photo} />
            </View>
          </View>
          <View style={[styles.card, s.card]}>
            <Line label="Vehicle" value={vehicleName(own.vehicle)} />
            <Line label="Number" value={own.registration} />
            {own.model && <Line label="Model" value={own.model} />}
            <Line label="Licence" value={own.licence} />
            <Line label="Valid until" value={own.licenceUntil ? dateText(own.licenceUntil) : 'Not known'} />
            <Line label="City" value={own.city} />
          </View>
          <Button
            title="Change Car or Licence"
            onPress={() =>
              confirm(
                'Change your car or licence?',
                'We check the new papers first. Until then you get no trips, and your open offers end.',
                'Change',
                () => setEditing(true),
              )
            }
          />
        </>
      )}
    </>
  );
}

function Back({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  return null;
}

type MessageProps = { icon: IconName; title: string; text: string; note?: string | null };
function Message({ icon, title, text, note }: MessageProps) {
  return (
    <View style={[styles.card, s.card, s.row]}>
      <Icon name={icon} size={34} />
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        {note && <Text style={s.note}>{note}</Text>}
        <Text style={[styles.muted, { marginTop: 4 }]}>{text}</Text>
      </View>
    </View>
  );
}

type FormProps = {
  account: Account;
  saved: DriverAccount | null;
  title: string;
  onSent: () => void;
  onBack: () => void;
  children: React.ReactNode;
};
// A photo that is on the server already, or one that was just chosen.
type Paper = { path: string } | { picture: Picture } | null;

function Form({ account, saved, title, onSent, onBack, children }: FormProps) {
  const [form, setForm] = useState<DriverForm>({
    name: saved?.name ?? account.name ?? '',
    city: saved?.city ?? account.city ?? '',
    licence: saved?.licence ?? '',
    licenceUntil: saved?.licenceUntil ?? '',
    vehicle: saved?.vehicle ?? '',
    registration: saved?.registration ?? '',
    model: saved?.model ?? '',
  });
  const [licencePhoto, setLicencePhoto] = useState<Paper>(saved?.licencePhoto ? { path: saved.licencePhoto } : null);
  const [carPhoto, setCarPhoto] = useState<Paper>(saved?.carPhoto ? { path: saved.carPhoto } : null);
  const [changed, setChanged] = useState(false);
  const { busy, run } = useAction();
  const set = (change: Partial<DriverForm>) => {
    setForm({ ...form, ...change });
    setChanged(true);
  };
  const leave = () => {
    if (busy) return;
    if (changed) confirm('Discard changes?', 'Your changes are not sent.', 'Discard', onBack);
    else onBack();
  };
  useBack(leave);

  // Remembers where a picture lies, so that trying again does not send it twice.
  const place = async (paper: Paper, keep: (paper: Paper) => void) => {
    if (!paper) throw new Error('Please add both photos.');
    if ('path' in paper) return paper.path;
    const path = await uploadPicture('driver-papers', account.id, paper.picture);
    keep({ path });
    return path;
  };
  const send = () => {
    const missing = (
      [
        [form.name.trim().length < 2, 'your name'],
        [!form.city.trim(), 'your city'],
        [form.licence.trim().length < 5, 'your licence number'],
        [!form.licenceUntil, 'until when your licence is valid'],
        [!licencePhoto, 'a photo of your licence'],
        [!form.vehicle, 'the type of your vehicle'],
        [form.registration.replace(/[^a-z0-9]/gi, '').length < 5, 'the number of your vehicle'],
        [!carPhoto, 'a photo of the registration certificate (RC)'],
      ] as const
    ).find(([empty]) => empty);
    if (missing) return Alert.alert('Something is missing', `Please add ${missing[1]}.`);
    void run(
      'Not sent',
      async () => applyAsDriver(form, await place(licencePhoto, setLicencePhoto), await place(carPhoto, setCarPhoto)),
      () => {
        setChanged(false);
        Alert.alert('Sent', 'We check your papers now. You get a message when we are done.');
        onSent();
      },
    );
  };
  const choose = (keep: (paper: Paper) => void) =>
    void run('Photo not added', () => choosePicture(), (picture) => {
      if (!picture) return;
      keep({ picture });
      setChanged(true);
    });

  return (
    <>
      <Header title={title} onBack={leave} />
      {children}
      <Text style={[styles.sectionTitle, s.section]}>You</Text>
      <FormField
        label="Name"
        value={form.name}
        onChangeText={(name) => set({ name })}
        placeholder="As on your licence"
        autoCapitalize="words"
        maxLength={100}
      />
      <FormField
        label="City"
        value={form.city}
        onChangeText={(city) => set({ city })}
        placeholder="Where you drive"
        autoCapitalize="words"
        maxLength={100}
      />
      <FormField
        label="Licence Number"
        value={form.licence}
        onChangeText={(licence) => set({ licence })}
        placeholder="As on the driving licence"
        autoCapitalize="characters"
        maxLength={25}
      />
      <Text style={s.label}>Licence valid until</Text>
      <View style={{ flexDirection: 'row' }}>
        <DateTimeField
          mode="date"
          label="Select Date"
          value={form.licenceUntil}
          onChange={(licenceUntil) => set({ licenceUntil })}
          earliest={new Date()}
        />
      </View>
      <PaperField label="Photo of the licence" paper={licencePhoto} onChoose={() => choose(setLicencePhoto)} />

      <Text style={[styles.sectionTitle, s.section]}>Your car</Text>
      <Text style={s.label}>Vehicle Type</Text>
      <ChooseVehicle value={form.vehicle} onChange={(vehicle) => set({ vehicle })} />
      <FormField
        label="Registration Number"
        value={form.registration}
        onChangeText={(registration) => set({ registration })}
        placeholder="As on the number plate"
        autoCapitalize="characters"
        maxLength={16}
      />
      <FormField
        label="Model (optional)"
        value={form.model}
        onChangeText={(model) => set({ model })}
        placeholder="For example: Maruti Ertiga"
        maxLength={80}
      />
      <PaperField
        label="Photo of the registration certificate (RC)"
        paper={carPhoto}
        onChoose={() => choose(setCarPhoto)}
      />
      <Text style={[styles.muted, { marginTop: 16, textAlign: 'center' }]}>
        Only our office sees these photos. While you are a driver, you cannot book trips with this account.
      </Text>
      <Button title={busy ? 'Please wait...' : 'Send for Checking'} onPress={send} />
    </>
  );
}

function PaperField({ label, paper, onChoose }: { label: string; paper: Paper; onChoose: () => void }) {
  return (
    <>
      <Text style={s.label}>{label}</Text>
      <View style={[styles.card, s.row, { padding: 14 }]}>
        {paper && 'path' in paper ? (
          <PrivatePicture folder="driver-papers" path={paper.path} label={label} style={s.paper} />
        ) : (
          <View style={[s.paper, { alignItems: 'center', justifyContent: 'center' }]}>
            <Icon name={paper ? 'check' : 'card-account-details-outline'} size={26} color={paper ? C.teal : C.muted} />
          </View>
        )}
        <Text style={[styles.muted, { flex: 1 }]}>{paper ? 'Photo added' : 'Not added yet'}</Text>
        <SmallButton title={paper ? 'Change' : 'Add Photo'} icon="camera" onPress={onChoose} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  note: { fontFamily: F.semi, fontSize: 14.5, lineHeight: 21, color: C.coral, marginTop: 4 },
  section: { marginTop: 26 },
  label: { fontFamily: F.semi, fontSize: 14, color: C.text, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  paper: { width: 64, height: 48, borderRadius: 10, backgroundColor: C.raised },
});
