import { Image, StyleSheet, Text, View } from 'react-native';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { useBack } from '../components/useBack';
import { C, F } from '../theme/colors';
import { EDGE, styles } from '../theme/styles';

const points: { icon: IconName; label: string }[] = [
  { icon: 'headset', label: '24/7 Support' },
  { icon: 'account-tie-hat', label: 'Trusted Drivers' },
  { icon: 'shield-check', label: 'Safe Rides' },
];

export function AboutScreen({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  return (
    <>
      <Header title="About Us" onBack={onBack} />
      <View style={s.photo}>
        <Image source={require('../../assets/app/car.png')} style={s.photoFill} resizeMode="contain" />
      </View>
      <Text style={s.name}>Shri Shyam Taxi</Text>
      <Text style={s.tagline}>Travel Safe • Travel Smart</Text>
      <Text style={s.text}>
        Shri Shyam Taxi is a trusted taxi booking platform in Dehradun, providing safe, reliable and
        affordable travel services for both customers and taxi suppliers.
      </Text>
      {points.map((point) => (
        <View key={point.label} style={s.point}>
          <View style={[styles.round, s.pointIcon]}>
            <Icon name={point.icon} size={23} color={C.ink} />
          </View>
          <Text style={s.pointText}>{point.label}</Text>
        </View>
      ))}
      <Text style={s.version}>Version 1.0.0</Text>
    </>
  );
}

const s = StyleSheet.create({
  photo: { marginHorizontal: -EDGE, aspectRatio: 1.8, paddingHorizontal: 28, backgroundColor: C.surface },
  photoFill: { width: '100%', height: '100%' },
  name: { fontFamily: F.bold, fontSize: 25, color: C.text, textAlign: 'center', letterSpacing: -0.6, marginTop: 14 },
  tagline: { fontFamily: F.medium, fontSize: 15.5, color: C.text, textAlign: 'center', marginTop: 8 },
  text: {
    fontFamily: F.medium,
    fontSize: 15.5,
    lineHeight: 25,
    color: C.muted,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 6,
  },
  point: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14, paddingHorizontal: 8 },
  pointIcon: { width: 38, height: 38, backgroundColor: C.gold },
  pointText: { fontFamily: F.semi, fontSize: 16.5, color: C.text },
  version: { fontFamily: F.regular, fontSize: 14, color: C.text, textAlign: 'center', marginTop: 32 },
});
