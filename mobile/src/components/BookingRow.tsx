import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bigDate, dayText, isActive, rupees, shortPlace, timeText, toIndianTime } from '../data/bookingRules';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking } from '../types';
import { AssignedDriver } from './AssignedDriver';
import { Status } from './Status';

// "children" stand below the booking, for example its buttons.
type Props = { booking: Booking; onOpen: (booking: Booking) => void; children?: ReactNode };

// One booking of a list: the date in large numbers, and where it goes.
export function BookingRow({ booking: b, onOpen, children }: Props) {
  const { date, time } = toIndianTime(b.pickupAt);
  const { day, month } = bigDate(date);
  const back = b.returnAt && toIndianTime(b.returnAt);
  return (
    <View style={s.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Booking ${b.number}, ${b.from} to ${b.to}, ${dayText(date)}`}
        style={s.booking}
        onPress={() => onOpen(b)}
      >
        <View style={s.date}>
          <Text style={s.day}>{day}</Text>
          <Text style={styles.muted}>{month}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={s.line}>
            <Status booking={b} />
            <Text style={s.small}>ID:{b.number}</Text>
          </View>
          <Text style={s.to}>{shortPlace(b.to)}</Text>
          <Text style={[styles.muted, { marginTop: 2 }]}>from {shortPlace(b.from)}</Text>
          <View style={[s.line, { marginTop: 10, alignItems: 'baseline' }]}>
            <Text style={[styles.muted, { flexShrink: 1 }]}>
              {timeText(time)}, {vehicleName(b.vehicle)}
              {b.trip === 'Round Trip' && ', Round Trip'}
            </Text>
            {b.fare !== null && <Text style={s.fare}>{rupees(b.fare)}</Text>}
            {b.status === 'pending' && (
              <Text style={[s.soon, b.offers > 0 && { color: C.gold }]}>
                {b.offers === 0 ? 'No offers yet' : b.offers === 1 ? '1 offer' : `${b.offers} offers`}
              </Text>
            )}
          </View>
          {back && (
            <Text style={[styles.muted, { marginTop: 4 }]}>
              Return: {dayText(back.date)}, {timeText(back.time)}
            </Text>
          )}
          {isActive(b) && b.status !== 'pending' && (
            <View style={{ marginTop: 10 }}>
              <AssignedDriver driver={b.driver} />
            </View>
          )}
        </View>
      </Pressable>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  row: { borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 18 },
  booking: { flexDirection: 'row', gap: 16 },
  date: { width: 52 },
  day: { fontFamily: F.bold, fontSize: 32, lineHeight: 38, letterSpacing: -1, color: C.text },
  line: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 10 },
  small: { fontFamily: F.regular, fontSize: 12.5, color: C.muted },
  to: { fontFamily: F.semi, fontSize: 19, lineHeight: 26, letterSpacing: -0.4, color: C.text, marginTop: 6 },
  fare: { fontFamily: F.semi, fontSize: 17, color: C.text },
  soon: { fontFamily: F.semi, fontSize: 13.5, color: C.text },
});
