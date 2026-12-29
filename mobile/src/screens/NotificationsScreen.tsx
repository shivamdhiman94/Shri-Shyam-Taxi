import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { onChange } from '../api/live';
import { loadNotices, loadNoticeSettings, markNoticeRead, saveNoticeSettings } from '../api/notifications';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Notice as State } from '../components/Notice';
import { useBack } from '../components/useBack';
import { momentText } from '../data/bookingRules';
import { pushIsPossible, startPush, type PushState } from '../data/push';
import { useAction } from '../data/useAction';
import { useLoad, usePages } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Notice, NoticeSettings } from '../types';

type Props = { profileId: string; onOpen: (notice: Notice) => void; onBack: () => void };

export function NotificationsScreen({ profileId, onOpen, onBack }: Props) {
  useBack(onBack);
  const list = usePages(async (last?: Notice) => {
    const { notices, more } = await loadNotices(last?.at);
    return { items: notices, more };
  });
  const settings = useLoad(loadNoticeSettings);
  const [push, setPush] = useState<PushState | null>(pushIsPossible ? null : 'unavailable');
  const { busy, run } = useAction();
  const turnOn = () => startPush().then(setPush, () => setPush('unavailable'));
  useEffect(() => {
    if (pushIsPossible) void turnOn();
    return onChange('notifications', undefined, () => void list.again(true));
  }, []);

  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  const readAll = () => void run('Not changed', () => markNoticeRead(), () => void list.again(true));
  const save = (change: Partial<NoticeSettings>) =>
    void run(
      'Not saved',
      () => saveNoticeSettings(profileId, { ...settings.data!, ...change }),
      () => void settings.again(true),
    );

  return (
    <>
      <Header title="Notifications" onBack={onBack} />
      {push && push !== 'on' && (
        <View style={[styles.card, s.card]}>
          <Text style={s.title}>This phone gets no push notifications</Text>
          <Text style={[styles.muted, { marginTop: 4 }]}>
            {push === 'unavailable'
              ? 'They do not work in this version of the app. You find every notification on this page.'
              : 'Please allow them, so that you do not miss a change of your booking.'}
          </Text>
          {push === 'off' && <Button title="Allow Notifications" onPress={() => void turnOn()} />}
          {push === 'refused' && <Button title="Open Settings" onPress={() => void Linking.openSettings()} />}
        </View>
      )}
      {settings.data && (
        <View style={[styles.card, s.card, { paddingVertical: 6 }]}>
          <Setting
            label="Push for bookings"
            value={settings.data.bookings}
            disabled={busy}
            onChange={(bookings) => save({ bookings })}
          />
          <Setting
            label="Push for chat"
            value={settings.data.chat}
            disabled={busy}
            onChange={(chat) => save({ chat })}
          />
        </View>
      )}
      {list.items?.some(({ read }) => !read) && (
        <Pressable accessibilityRole="button" hitSlop={8} style={s.all} onPress={readAll}>
          <Text style={styles.link}>Mark all as read</Text>
        </Pressable>
      )}
      <State
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'No notifications yet'}
      />
      {list.items?.map((notice) => (
        <Pressable
          key={notice.id}
          accessibilityRole="button"
          accessibilityLabel={`${notice.title}${notice.read ? '' : ', new'}`}
          style={[styles.card, s.notice]}
          onPress={() => onOpen(notice)}
        >
          <Icon name={notice.kind === 'chat' ? 'ion:chatbubble-ellipses' : notice.kind === 'admin' ? 'alert' : 'car'} />
          <View style={{ flex: 1 }}>
            <Text style={[s.title, notice.read && { fontFamily: F.medium }]}>{notice.title}</Text>
            <Text style={[styles.muted, { marginTop: 3 }]}>{notice.text}</Text>
            <Text style={s.time}>{momentText(notice.at)}</Text>
          </View>
          {!notice.read && <View style={s.dot} />}
        </Pressable>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

type SettingProps = { label: string; value: boolean; disabled: boolean; onChange: (on: boolean) => void };
function Setting({ label, value, disabled, onChange }: SettingProps) {
  return (
    <View style={s.setting}>
      <Text style={[s.title, { flex: 1, fontFamily: F.medium }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: C.orange, false: '#C9C6CF' }}
        thumbColor={C.white}
      />
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 10 },
  setting: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  all: { alignSelf: 'flex-end', marginTop: 16 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, marginTop: 12 },
  title: { fontFamily: F.semi, fontSize: 15, color: C.text },
  time: { fontFamily: F.regular, fontSize: 12.5, color: C.muted, marginTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#F40F0F' },
});
