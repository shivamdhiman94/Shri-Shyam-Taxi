import { StyleSheet, View } from 'react-native';
import { C } from '../theme/colors';

// The dashed line of a road, from one dot down to the next. Drawn as pieces, because phones draw a dashed border on
// one side only as a full line.
export function RoadLine({ color = C.gold }: { color?: string }) {
  return (
    <View style={s.line}>
      {/* On top of the line and not inside it, so that the pieces do not make it longer. */}
      <View style={s.pieces}>
        {Array.from({ length: 24 }, (_, i) => (
          <View key={i} style={[s.piece, { backgroundColor: color }]} />
        ))}
      </View>
    </View>
  );
}

export function RoadDot({ color = C.gold, full = true }: { color?: string; full?: boolean }) {
  return <View style={[s.dot, { borderColor: color }, full && { backgroundColor: color }]} />;
}

const s = StyleSheet.create({
  line: { flex: 1, width: 3, overflow: 'hidden', marginVertical: 6 },
  pieces: { position: 'absolute', top: 0, left: 0, gap: 5 },
  piece: { width: 3, height: 7, borderRadius: 1, flexShrink: 0 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3 },
});
