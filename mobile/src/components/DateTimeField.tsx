import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { dateText, fromIndianTime, timeText, toIndianTime } from '../data/bookingRules';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Button } from './Button';
import { Icon } from './Icon';

type Props = {
  mode: 'date' | 'time';
  label: string;
  // "2026-12-31" or "18:05" in Indian time, or empty.
  value: string;
  onChange: (value: string) => void;
  // For dates only.
  earliest?: Date;
  latest?: Date;
};

// Opens the date or time picker of the phone: a dialog on Android, a sheet with "Done" on the iPhone.
export function DateTimeField({ mode, label, value, onChange, earliest, latest }: Props) {
  const [draft, setDraft] = useState<Date | null>(null);
  const choose = (moment: Date) => onChange(toIndianTime(moment)[mode]);

  const start = () => {
    if (value) return mode === 'date' ? fromIndianTime(value, '12:00') : fromIndianTime('2026-01-01', value);
    return earliest ?? new Date();
  };
  const settings = {
    mode,
    minimumDate: mode === 'date' ? earliest : undefined,
    maximumDate: mode === 'date' ? latest : undefined,
    timeZoneName: 'Asia/Kolkata',
  };
  const open = () => {
    if (Platform.OS !== 'android') return setDraft(start());
    DateTimePickerAndroid.open({
      ...settings,
      value: start(),
      is24Hour: false,
      onChange: (event, moment) => {
        if (event.type === 'set' && moment) choose(moment);
      },
    });
  };

  const shown = value && (mode === 'date' ? dateText(value) : timeText(value));
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: shown }}
        style={[styles.card, s.field]}
        onPress={open}
      >
        <Icon name={mode === 'date' ? 'calendar-month-outline' : 'clock-outline'} size={22} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {shown ? <Text style={s.label}>{label}</Text> : null}
          <Text style={[s.text, !shown && { color: C.muted }]} numberOfLines={1} adjustsFontSizeToFit>
            {shown || label}
          </Text>
        </View>
      </Pressable>
      {draft && (
        <Modal transparent animationType="slide" onRequestClose={() => setDraft(null)}>
          <Pressable accessibilityLabel="Close" style={s.outside} onPress={() => setDraft(null)} />
          <View style={s.sheet}>
            <Text style={styles.sectionTitle}>{label}</Text>
            <DateTimePicker
              {...settings}
              value={draft}
              display="spinner"
              themeVariant="dark"
              onChange={(_, moment) => moment && setDraft(moment)}
            />
            <Button
              title="Done"
              onPress={() => {
                choose(draft);
                setDraft(null);
              }}
            />
          </View>
        </Modal>
      )}
    </>
  );
}

const s = StyleSheet.create({
  // Two fields share a line. On a very small phone each gets its own, so that nothing is cut off.
  field: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 150,
    height: 62,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 14,
    paddingRight: 6,
  },
  label: { fontFamily: F.regular, fontSize: 12, color: C.muted },
  text: { fontFamily: F.semi, fontSize: 15, color: C.text },
  outside: { flex: 1, backgroundColor: C.shade },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 34 },
});
