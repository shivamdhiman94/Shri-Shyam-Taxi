import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { allStatuses, noFilter, statusGroups, statusLabel } from '../data/bookingRules';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingFilter, BookingStatus, TripType } from '../types';
import { Button } from './Button';
import { DateTimeField } from './DateTimeField';

type Props = { filter: BookingFilter; setFilter: (filter: BookingFilter) => void };

const sameStatuses = (one: BookingStatus[], two: BookingStatus[]) =>
  one.length === two.length && one.every((status) => two.includes(status));

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.pill, s.chip, on && s.on]}
    >
      <Text style={[styles.pillText, !on && { color: C.text }]}>{label}</Text>
    </Pressable>
  );
}

// The quick choice above the list.
export function StatusChips({ filter, setFilter }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -18, marginTop: 14 }}
      contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}
    >
      {statusGroups.map(({ label, statuses }) => (
        <Chip
          key={label}
          label={label}
          on={sameStatuses(filter.statuses, statuses)}
          onPress={() => setFilter({ ...filter, statuses })}
        />
      ))}
    </ScrollView>
  );
}

const trips: (TripType | null)[] = [null, 'One Way', 'Round Trip'];

// Every filter, in a sheet. Nothing changes before "Show Bookings".
export function FilterSheet({ filter, setFilter, onClose }: Props & { onClose: () => void }) {
  const [draft, setDraft] = useState(filter);
  const set = (change: Partial<BookingFilter>) => setDraft({ ...draft, ...change });
  const toggle = (status: BookingStatus) =>
    set({
      statuses: draft.statuses.includes(status)
        ? draft.statuses.filter((one) => one !== status)
        : [...draft.statuses, status],
    });
  const show = () => {
    if (draft.from && draft.to && draft.from > draft.to) {
      Alert.alert('Check dates', '"To" must not be before "From".');
      return;
    }
    setFilter(draft);
    onClose();
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={s.outside} onPress={onClose} />
      <View style={s.sheet}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={s.head}>
            <Text style={styles.sectionTitle}>Filter</Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => setDraft({ ...noFilter, search: draft.search })}
            >
              <Text style={styles.link}>Clear all</Text>
            </Pressable>
          </View>
          <Text style={s.label}>Status</Text>
          <View style={s.chips}>
            {allStatuses.map((status) => (
              <Chip
                key={status}
                label={statusLabel[status]}
                on={draft.statuses.includes(status)}
                onPress={() => toggle(status)}
              />
            ))}
          </View>
          <Text style={s.label}>Trip Type</Text>
          <View style={s.chips}>
            {trips.map((trip) => (
              <Chip
                key={trip ?? 'both'}
                label={trip ?? 'Both'}
                on={draft.trip === trip}
                onPress={() => set({ trip })}
              />
            ))}
          </View>
          <Text style={s.label}>Pickup Date</Text>
          <View style={[s.chips, { gap: 12 }]}>
            <DateTimeField mode="date" label="From" value={draft.from} onChange={(from) => set({ from })} />
            <DateTimeField mode="date" label="To" value={draft.to} onChange={(to) => set({ to })} />
          </View>
          <Button title="Show Bookings" onPress={show} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  chip: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  on: { backgroundColor: C.orange, borderColor: C.orange },
  outside: { flex: 1, minHeight: 60, backgroundColor: 'rgba(15, 26, 75, 0.35)' },
  sheet: { flexShrink: 1, backgroundColor: C.bg, padding: 20, paddingBottom: 34 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: F.semi, fontSize: 14.5, color: C.text, marginTop: 16, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
