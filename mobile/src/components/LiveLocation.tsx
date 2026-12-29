import { useEffect } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { onChange } from '../api/live';
import { loadPosition } from '../api/trips';
import { agoText } from '../data/bookingRules';
import { useEvery, useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Button } from './Button';
import { Icon } from './Icon';
import { Notice } from './Notice';

// A position older than this says little about where the driver is now.
const OLD_SECONDS = 180;

// Where the driver of a trip is, for its customer and for admins.
export function LiveLocation({ bookingId }: { bookingId: string }) {
  const { data, problem, loading, again } = useLoad(() => loadPosition(bookingId), bookingId);
  useEffect(() => onChange('trip_locations', `booking_id=eq.${bookingId}`, () => void again(true)), [bookingId]);
  useEvery(15, () => void again(true));
  const old = data && Date.now() - data.at.getTime() > OLD_SECONDS * 1000;
  const show = () =>
    Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${data!.latitude},${data!.longitude}`,
    ).catch(() => Alert.alert('Map not opened', 'Please try again.'));

  return (
    <View style={[styles.card, s.card]}>
      <View style={s.top}>
        <Icon name="map-marker" size={28} color={old ? C.muted : C.orange} />
        <Text style={s.title}>Live Location</Text>
      </View>
      {!data && (
        <Notice
          problem={problem}
          loading={loading}
          onRetry={() => void again()}
          empty="The driver does not share the location at the moment."
        />
      )}
      {data && (
        <>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            Last updated {agoText(data.at)}
            {data.accuracy !== null && `, about ${Math.max(1, Math.round(data.accuracy))} m exact`}
          </Text>
          {old && (
            <Text style={[styles.muted, { marginTop: 4, color: C.red }]}>
              No newer position. The phone of the driver may have no signal.
            </Text>
          )}
          <Button title="Open Map" onPress={() => void show()} />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
});
