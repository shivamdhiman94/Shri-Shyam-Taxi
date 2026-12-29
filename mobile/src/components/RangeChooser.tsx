import { ScrollView, View } from 'react-native';
import { daysAgo } from '../data/bookingRules';
import { EDGE } from '../theme/styles';
import { Chip } from './BookingFilters';
import { DateTimeField } from './DateTimeField';

export type Range = { name: string; from: string; to: string };
// Both days count, and every day is an Indian day.
const quick: { name: string; days: () => [string, string] }[] = [
  { name: 'Today', days: () => [daysAgo(0), daysAgo(0)] },
  { name: 'Yesterday', days: () => [daysAgo(1), daysAgo(1)] },
  { name: 'Last 7 days', days: () => [daysAgo(6), daysAgo(0)] },
  { name: 'Last 30 days', days: () => [daysAgo(29), daysAgo(0)] },
  { name: 'This month', days: () => [`${daysAgo(0).slice(0, 7)}-01`, daysAgo(0)] },
];
export function rangeOf(name: string): Range {
  const [from, to] = quick.find((one) => one.name === name)!.days();
  return { name, from, to };
}
export const isGoodRange = ({ from, to }: Range) => Boolean(from && to && from <= to);

export function RangeChooser({ range, onChange }: { range: Range; onChange: (range: Range) => void }) {
  const custom = range.name === 'Custom';
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -EDGE, marginTop: 8 }}
        contentContainerStyle={{ paddingHorizontal: EDGE, gap: 8 }}
      >
        {quick.map(({ name }) => (
          <Chip key={name} label={name} on={range.name === name} onPress={() => onChange(rangeOf(name))} />
        ))}
        <Chip label="Custom" on={custom} onPress={() => onChange({ ...range, name: 'Custom' })} />
      </ScrollView>
      {custom && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
          <DateTimeField
            mode="date"
            label="From"
            value={range.from}
            onChange={(from) => onChange({ ...range, from })}
          />
          <DateTimeField mode="date" label="To" value={range.to} onChange={(to) => onChange({ ...range, to })} />
        </View>
      )}
    </>
  );
}
