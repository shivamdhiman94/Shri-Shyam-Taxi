import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { onChange } from '../api/live';
import { chooseOffer, loadOffers } from '../api/market';
import { rupees } from '../data/bookingRules';
import { confirm, useAction } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Offer } from '../types';
import { Button } from './Button';
import { DriverPhoto } from './DriverPhoto';
import { Notice } from './Notice';

type Props = { bookingId: string; onChosen: () => void };

// The drivers who want this trip, for the customer. The cheapest comes first.
export function Offers({ bookingId, onChosen }: Props) {
  const list = useLoad(() => loadOffers(bookingId), bookingId);
  const { busy, run } = useAction();
  // Every offer also makes a notification.
  useEffect(() => onChange('notifications', undefined, () => void list.again(true)), []);
  useEvery(20, () => void list.again(true));

  const choose = (offer: Offer) =>
    confirm(
      `Choose ${offer.driver}?`,
      `The trip costs ${rupees(offer.price)}. You both get each other's number. You pay in this app after the trip.`,
      'Choose Driver',
      () =>
        void run(
          'Not chosen',
          async () => {
            try {
              await chooseOffer(offer);
            } catch (error) {
              // The price changed, or the driver is gone. The list shows it.
              void list.again(true);
              throw error;
            }
          },
          onChosen,
        ),
    );

  const count = list.data?.length ?? 0;
  return (
    <>
      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>
        {count === 0 ? 'Offers' : count === 1 ? '1 driver wants this trip' : `${count} drivers want this trip`}
      </Text>
      <Notice
        problem={list.problem}
        loading={!list.data}
        onRetry={() => void list.again()}
        empty={count === 0 && 'No offer yet. You get a message when a driver sends a price.'}
      />
      {list.data?.map((offer) => (
        <View key={offer.id} style={[styles.card, s.card]}>
          <View style={s.top}>
            <DriverPhoto path={offer.photo} name={offer.driver} />
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{offer.driver}</Text>
              <Text style={styles.muted}>{[vehicleName(offer.vehicle), offer.model].filter(Boolean).join(' • ')}</Text>
              <Text style={styles.muted}>
                {offer.trips === 0 ? 'New driver' : offer.trips === 1 ? '1 trip done' : `${offer.trips} trips done`}
              </Text>
            </View>
            <Text style={s.price}>{rupees(offer.price)}</Text>
          </View>
          {offer.note && <Text style={[styles.muted, { marginTop: 10 }]}>{offer.note}</Text>}
          <Button title={busy ? 'Please wait...' : `Choose ${offer.driver.split(' ')[0]}`} onPress={() => choose(offer)} />
        </View>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  price: { fontFamily: F.bold, fontSize: 21, letterSpacing: -0.6, color: C.gold },
});
