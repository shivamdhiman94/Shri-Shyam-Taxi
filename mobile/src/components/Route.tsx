import { StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { RoadDot, RoadLine } from './RoadLine';

type Stop = { label: string; place: string };

// From one place to the other, one below the other with the road between them.
export function Route({ from, to }: { from: Stop; to: Stop }) {
  return (
    <View style={s.route}>
      <View style={s.road}>
        <RoadDot color={C.text} full={false} />
        <RoadLine />
        <RoadDot />
      </View>
      <View style={{ flex: 1, gap: 18 }}>
        {[from, to].map(({ label, place }) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${place}`}>
            <Text style={styles.muted}>{label}</Text>
            <Text style={s.place}>{place}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  route: { flexDirection: 'row', gap: 16 },
  road: { alignItems: 'center', paddingTop: 5, paddingBottom: 30 },
  place: { fontFamily: F.semi, fontSize: 19, lineHeight: 26, letterSpacing: -0.4, color: C.text },
});
