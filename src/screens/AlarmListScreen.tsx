import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import * as Location from 'expo-location';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { distanceMeters } from '../geo';
import { deleteAlarm, loadAlarms, saveAlarms } from '../storage';
import { requestLocationPermissions, syncTracking } from '../tracking';
import { triggerAlarm } from '../alarm';
import { IS_EXPO_GO, type Settings } from '../settings';
import { colors, fonts } from '../theme';
import { easeOut, springy, useSequence } from '../motion';
import { Button, Icon, Title, Toggle } from '../components/ui';
import Ticket, { TICKET_GAP, type TicketEffect } from '../components/Ticket';
import type { Alarm } from '../types';

/** Başka bir ekrandan dönüldüğünde listede oynatılacak hareket. */
export type ListEvent = { id: string; type: 'created' | 'edited' | 'rang'; at: number };

type Props = {
  settings: Settings | null;
  onChangeSettings: (s: Settings) => void;
  /** Harita ekranı üstteyken biletler dışarı kayar. */
  away: boolean;
  event: ListEvent | null;
  onNew: () => void;
  onEdit: (alarm: Alarm) => void;
  onTestRing: () => void;
};

export default function AlarmListScreen(props: Props) {
  const { settings, onChangeSettings, away, event, onNew, onEdit, onTestRing } = props;
  const insets = useSafeAreaInsets();
  const { after, reduced } = useSequence();
  const scroll = useRef<ScrollViewInstance>(null);
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null);
  const [effects, setEffects] = useState<Record<string, TicketEffect>>({});
  const [removing, setRemoving] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await loadAlarms();
    setAlarms(next);
    setLoaded(true);
    return next;
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000); // arka plan görevi bir alarmı kapatmış olabilir
    return () => clearInterval(id);
  }, [refresh]);

  const play = useCallback(
    (next: Record<string, TicketEffect>, ms: number) => {
      setEffects(next);
      after(ms, () => setEffects((current) => (current === next ? {} : current)));
    },
    [after],
  );

  useEffect(() => {
    if (!event) return;
    refresh().then((list) => {
      if (event.type === 'rang') {
        play({ [event.id]: 'off' }, 500);
        return;
      }
      const next: Record<string, TicketEffect> = { [event.id]: 'new' };
      if (event.type === 'created') {
        scroll.current?.scrollTo({ y: 0, animated: false });
        for (const a of list) if (a.id !== event.id) next[a.id] = 'shift';
      }
      play(next, 1100);
    });
  }, [event, refresh, play]);

  // Ön plandayken mesafeyi canlı göster.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const { granted } = await Location.getForegroundPermissionsAsync();
      if (!granted || cancelled) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
        (loc) => setHere(loc.coords),
      );
      if (cancelled) sub.remove();
    })().catch(() => {});
    return () => {
      cancelled = true;
      sub?.remove();
    };
    // İlk alarm kurulurken izin verilmiş olabilir: haritadan dönünce yeniden dene.
  }, [away]);

  const toggle = async (alarm: Alarm, active: boolean) => {
    if (active) {
      const perm = await requestLocationPermissions();
      if (perm === 'no-foreground') {
        Alert.alert('Konum izni gerekli', 'Alarmın çalışması için konum iznini vermelisin.');
        return;
      }
    }
    const next = alarms.map((a) => (a.id === alarm.id ? { ...a, active } : a));
    setAlarms(next);
    play({ [alarm.id]: active ? 'on' : 'off' }, 500);
    await saveAlarms(next);
    await syncTracking();
  };

  const remove = (alarm: Alarm) => {
    Alert.alert('Alarm silinsin mi?', alarm.name, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => {
          setRemoving(alarm.id);
          after(450, async () => {
            setAlarms(await deleteAlarm(alarm.id));
            setRemoving(null);
            await syncTracking();
          });
        },
      },
    ]);
  };

  const testRing = async () => {
    await triggerAlarm({
      id: 'test',
      name: 'Test alarmı',
      latitude: 0,
      longitude: 0,
      radius: 0,
      active: false,
      createdAt: Date.now(),
    });
    onTestRing();
  };

  const anyActive = alarms.some((a) => a.active);
  const demo = settings?.demoMode ?? false;
  const fade = {
    opacity: away ? 0 : 1,
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: reduced ? 0 : 300,
    transitionDelay: away || reduced ? 0 : 180,
    transitionTimingFunction: easeOut,
  } as const;

  return (
    <View
      style={[styles.container, { paddingTop: insets.top }]}
      pointerEvents={away ? 'none' : 'auto'}
      accessibilityElementsHidden={away}
      importantForAccessibility={away ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={[styles.header, fade, { transform: [{ translateY: away ? -30 : 0 }] }]}>
        <Title style={styles.title} accessibilityRole="header">
          Biletlerim
        </Title>
        <Button onPress={testRing} faceStyle={styles.test} hitSlop={6}>
          <Icon name="bell" size={18} color={colors.white} />
          <Title style={styles.testText}>Alarmı dene</Title>
        </Button>
      </Animated.View>

      <ScrollView
        ref={scroll}
        style={styles.flex}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {alarms.map((alarm, i) => (
          <Ticket
            key={alarm.id}
            alarm={alarm}
            index={i}
            distance={here ? distanceMeters(here, alarm) : null}
            away={away}
            removing={removing === alarm.id}
            effect={effects[alarm.id]}
            onPress={() => onEdit(alarm)}
            onLongPress={() => remove(alarm)}
            onToggle={(v) => toggle(alarm, v)}
          />
        ))}

        <Animated.View style={[styles.below, fade]}>
          {loaded && alarms.length === 0 && (
            <View style={styles.empty}>
              <Title style={styles.emptyTitle}>Henüz biletin yok</Title>
              <Title style={styles.note}>Haritadan bir hedef seç, yaklaşınca seni uyandırayım.</Title>
            </View>
          )}
          {alarms.length > 0 && (
            <Title style={styles.note}>
              {!anyActive
                ? 'Takip kapalı. Uyanmak istediğin bileti aç.'
                : demo
                  ? 'Takip açık. Uygulamayı açık bırak, ekran kapanmaz.'
                  : 'Takip açık. Telefonu kilitleyip uyuyabilirsin.'}
              {' Silmek için bilete basılı tut.'}
            </Title>
          )}
          <View style={styles.demo}>
            <View style={styles.flex}>
              <Title style={styles.demoTitle}>Demo modu</Title>
              <Title style={styles.note}>
                {IS_EXPO_GO
                  ? 'Expo Go’da hep açık. Alarm yalnızca uygulama ekranı açıkken çalışır.'
                  : 'Yalnızca uygulama açıkken çalışır, arka plan izni istemez.'}
              </Title>
            </View>
            <Toggle
              value={demo}
              label="Demo modu"
              offColor={colors.switchOffOnBg}
              disabled={IS_EXPO_GO || !settings}
              onChange={(v) => settings && onChangeSettings({ ...settings, demoMode: v })}
            />
          </View>
        </Animated.View>
      </ScrollView>

      <Animated.View
        style={[
          styles.footer,
          {
            paddingBottom: Math.max(insets.bottom, 16) + 8,
            transform: [{ translateY: away ? 160 : 0 }],
            transitionProperty: 'transform',
            transitionDuration: reduced ? 0 : 500,
            transitionTimingFunction: springy,
          },
        ]}
      >
        <Button onPress={onNew} faceStyle={styles.newButton}>
          <Icon name="plus" />
          <Title style={styles.newText}>Yeni bilet kes</Title>
        </Button>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    // Expo Go'nun sağ üstteki dişli düğmesiyle çakışmasın.
    paddingRight: IS_EXPO_GO ? 68 : 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  title: { fontFamily: fonts.black, fontSize: 32, lineHeight: 40, letterSpacing: -0.8, color: colors.white },
  test: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  testText: { fontSize: 15, color: colors.white },
  list: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: TICKET_GAP },
  below: { gap: 14, paddingHorizontal: 4, paddingTop: 2 },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 48 },
  emptyTitle: { fontFamily: fonts.black, fontSize: 24, color: colors.white },
  note: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.muted },
  demo: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  demoTitle: { fontSize: 17, color: colors.white },
  footer: { paddingHorizontal: 16, paddingTop: 10 },
  newButton: {
    height: 58,
    borderRadius: 14,
    backgroundColor: colors.pink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  newText: { fontSize: 19 },
});
