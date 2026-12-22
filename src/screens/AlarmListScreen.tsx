import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import * as Location from 'expo-location';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { distanceMeters } from '../geo';
import { activeFirst, deleteAlarm, loadAlarms, saveAlarms } from '../storage';
import { requestLocationPermissions, syncTracking } from '../tracking';
import { triggerAlarm } from '../alarm';
import { IS_EXPO_GO, type Settings } from '../settings';
import { colors, fonts } from '../theme';
import { easeOut, springy, useSequence } from '../motion';
import { Button, Icon, Title, Toggle } from '../components/ui';
import { OpeningScene } from '../components/Opening';
import Ticket, {
  BODY_EFFECTS,
  MOVE_MS,
  TICKET_GAP,
  TICKET_MARGIN,
  type TicketEffect,
} from '../components/Ticket';
import { openingEnd, popIn } from '../opening';
import type { Alarm } from '../types';

/** Başka bir ekrandan dönüldüğünde listede oynatılacak hareket. */
export type ListEvent = { id: string; type: 'created' | 'edited' | 'rang'; at: number };

type Props = {
  settings: Settings | null;
  onChangeSettings: (s: Settings) => void;
  /** Harita ekranı üstteyken biletler dışarı kayar. */
  away: boolean;
  event: ListEvent | null;
  /** Uygulama yeni açıldıysa rota ve pin hareketini oynatır. */
  opening: boolean;
  onNew: () => void;
  onEdit: (alarm: Alarm) => void;
  onTestRing: () => void;
};

/** Açılışta sırayla zıplayan biletler; ekranda görünmeyenler sonuncuyla birlikte gelir. */
const MAX_POPS = 5;
const UNDO_MS = 5000;
const UNDO_IN = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: 24 }, { scale: 0.9 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  },
  animationDuration: 400,
  animationTimingFunction: springy,
} as const;
/** Biletlerin altındaki bölüm de onlarla birlikte kayar. */
const BELOW = 'below';

/** `index`. sıradan sonraki her şey aynı anda kayar. */
function moveFrom(list: Alarm[], index: number, effect: 'rise' | 'shift') {
  const moves: Record<string, TicketEffect> = { [BELOW]: effect };
  for (const a of list.slice(index)) moves[a.id] = effect;
  return moves;
}

/** Biletler aynı kalıp yalnızca sıra değiştiyse, her biletin kaç sıra öteden geldiği. */
function reorder(before: Alarm[], next: Alarm[]) {
  const moves: Record<string, number> = {};
  if (before.length !== next.length) return moves;
  for (const [i, a] of next.entries()) {
    const old = before.findIndex((b) => b.id === a.id);
    if (old < 0) return {};
    if (old !== i) moves[a.id] = old - i;
  }
  return moves;
}

export default function AlarmListScreen(props: Props) {
  const { settings, onChangeSettings, away, event, opening, onNew, onEdit, onTestRing } = props;
  const insets = useSafeAreaInsets();
  const { after, reduced } = useSequence();
  const scroll = useRef<ScrollViewInstance>(null);
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null);
  const [effects, setEffects] = useState<Record<string, TicketEffect>>({});
  const [moves, setMoves] = useState<Record<string, number>>({});
  const shown = useRef<Alarm[]>([]);
  /** Sil ve Yıldızla düğmeleri açık duran bilet. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ alarm: Alarm; index: number } | null>(null);
  const screen = useWindowDimensions();
  const [viewHeight, setViewHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const fits = contentHeight <= viewHeight;
  // Açılış: kayıtlı biletler okununca oynar, kaç öge zıplayacağı böylece bilinir.
  const [phase, setPhase] = useState<'wait' | 'play' | 'done'>(opening && !reduced ? 'wait' : 'done');
  const bottomSpace = Math.max(insets.bottom, 16) + 8;

  /** Listeyi yeniler; sırası değişen biletler yeni yerine kayarak gider. */
  const show = useCallback(
    (next: Alarm[]) => {
      const from = reorder(shown.current, next);
      shown.current = next;
      setAlarms(next);
      if (Object.keys(from).length === 0) return;
      setMoves(from);
      after(MOVE_MS, () => setMoves((current) => (current === from ? {} : current)));
    },
    [after],
  );

  const refresh = useCallback(async () => {
    const next = await loadAlarms();
    show(next);
    setLoaded(true);
    return next;
  }, [show]);

  useEffect(() => {
    refresh().finally(() => setPhase((p) => (p === 'wait' ? 'play' : p)));
    const id = setInterval(refresh, 3000); // arka plan görevi bir alarmı kapatmış olabilir
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (phase !== 'play') return;
    const id = setTimeout(() => setPhase('done'), openingEnd(MAX_POPS + 5));
    return () => clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(id);
  }, [undo]);

  useEffect(() => {
    if (!away) return;
    setOpenId(null);
    setUndo(null);
  }, [away]);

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
        next[BELOW] = 'shift';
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
    const next = activeFirst(alarms.map((a) => (a.id === alarm.id ? { ...a, active } : a)));
    show(next);
    play({ [alarm.id]: active ? 'on' : 'off' }, MOVE_MS);
    await saveAlarms(next);
    await syncTracking();
  };

  const star = (alarm: Alarm) => {
    setOpenId(null);
    // Yıldız, bilet yerine oturunca basılır.
    after(280, async () => {
      const next = (await loadAlarms()).map((a) =>
        a.id === alarm.id ? { ...a, starred: !alarm.starred } : a,
      );
      await saveAlarms(next);
      show(next);
      play({ [alarm.id]: 'star' }, 500);
    });
  };

  const remove = async (alarm: Alarm) => {
    const index = alarms.findIndex((a) => a.id === alarm.id);
    const next = await deleteAlarm(alarm.id);
    show(next);
    setOpenId(null);
    setUndo({ alarm, index });
    play(moveFrom(next, index, 'rise'), 550);
    await syncTracking();
  };

  const restore = async () => {
    if (!undo) return;
    setUndo(null);
    const list = await loadAlarms();
    list.splice(undo.index, 0, undo.alarm);
    const next = activeFirst(list);
    await saveAlarms(next);
    show(next);
    play({ ...moveFrom(next, next.indexOf(undo.alarm) + 1, 'shift'), [undo.alarm.id]: 'new' }, 1100);
    await syncTracking();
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
  // Biletlerden biri açıkken başka bir yere dokunmak yalnızca onu kapatır.
  const closing = (action: () => void) => (openId ? setOpenId(null) : action());
  const pops = Math.min(Math.max(alarms.length, 1), MAX_POPS);
  const pop = (i: number) => (phase === 'play' ? popIn(i) : undefined);
  const fade = {
    opacity: away ? 0 : 1,
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: reduced ? 0 : 300,
    transitionDelay: away || reduced ? 0 : 180,
    transitionTimingFunction: easeOut,
  } as const;
  const belowEffect = effects[BELOW];

  return (
    <View
      style={[styles.container, { paddingTop: insets.top }]}
      pointerEvents={away ? 'none' : 'auto'}
      accessibilityElementsHidden={away}
      importantForAccessibility={away ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={[styles.header, fade, { transform: [{ translateY: away ? -30 : 0 }] }]}>
        <Animated.View style={pop(0)}>
          <Title style={styles.title} accessibilityRole="header">
            Biletlerim
          </Title>
        </Animated.View>
        <Animated.View style={pop(1)}>
          <Button onPress={testRing} faceStyle={styles.test} hitSlop={6}>
            <Icon name="bell" size={18} color={colors.white} />
            <Title style={styles.testText}>Alarmı dene</Title>
          </Button>
        </Animated.View>
      </Animated.View>

      <ScrollView
        ref={scroll}
        // Liste ekrana sığıyorsa kopan parçalar kenarından kesilmeden uçar.
        style={[styles.flex, fits && styles.overflowing]}
        onLayout={(e) => setViewHeight(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setContentHeight(h)}
        onScrollBeginDrag={() => setOpenId(null)}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {(phase === 'wait' ? [] : alarms).map((alarm, i) => (
          <Ticket
            key={alarm.id}
            alarm={alarm}
            index={i}
            distance={here ? distanceMeters(here, alarm) : null}
            away={away}
            effect={effects[alarm.id]}
            move={moves[alarm.id]}
            entrance={pop(2 + Math.min(i, MAX_POPS - 1))}
            open={openId === alarm.id}
            onOpenChange={(open) => setOpenId((id) => (open ? alarm.id : id === alarm.id ? null : id))}
            onPress={() => closing(() => onEdit(alarm))}
            onToggle={(v) => closing(() => toggle(alarm, v))}
            onStar={() => star(alarm)}
            onDelete={() => remove(alarm)}
          />
        ))}

        <Animated.View style={belowEffect && !reduced ? BODY_EFFECTS[belowEffect] : undefined}>
          <Animated.View style={[styles.below, fade]}>
            {loaded && alarms.length === 0 && (
              <Animated.View style={[styles.empty, pop(2)]}>
                <Title style={styles.emptyTitle}>Henüz biletin yok</Title>
                <Title style={styles.emptyText}>Haritadan bir hedef seç, yaklaşınca seni uyandırayım.</Title>
              </Animated.View>
            )}
            {alarms.length > 0 && (
              <Animated.View style={pop(2 + pops)}>
                <Title style={styles.note}>
                  {!anyActive
                    ? 'Takip kapalı. Uyanmak istediğin bileti aç.'
                    : demo
                      ? 'Takip açık. Uygulamayı açık bırak, ekran kapanmaz.'
                      : 'Takip açık. Telefonu kilitleyip uyuyabilirsin.'}
                  {' Silmek ya da yıldızlamak için bileti sağa kaydır.'}
                </Title>
              </Animated.View>
            )}
            <Animated.View style={[styles.demo, pop(3 + pops)]}>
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
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </ScrollView>

      <Animated.View
        style={[
          styles.footer,
          {
            paddingBottom: bottomSpace,
            transform: [{ translateY: away ? 160 : 0 }],
            transitionProperty: 'transform',
            transitionDuration: reduced ? 0 : 500,
            transitionTimingFunction: springy,
          },
        ]}
      >
        {undo && (
          <Animated.View style={[styles.undo, !reduced && UNDO_IN]} accessibilityLiveRegion="polite">
            <Title style={styles.undoText} numberOfLines={1}>
              {undo.alarm.name} silindi
            </Title>
            <Button onPress={restore} faceStyle={styles.undoButton}>
              <Title style={styles.undoAction}>Geri al</Title>
            </Button>
          </Animated.View>
        )}
        <Animated.View style={pop(4 + pops)}>
          <Button onPress={() => closing(onNew)} faceStyle={styles.newButton}>
            <Icon name="plus" />
            <Title style={styles.newText}>Yeni bilet kes</Title>
          </Button>
        </Animated.View>
      </Animated.View>

      {phase === 'wait' && <View style={[styles.skip, { backgroundColor: colors.ticket }]} />}
      {phase === 'play' && (
        // Dokununca açılış atlanır.
        <Pressable style={styles.skip} accessible={false} onPress={() => setPhase('done')}>
          <OpeningScene width={screen.width} height={screen.height} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  overflowing: { overflow: 'visible', zIndex: 1 },
  skip: { ...StyleSheet.absoluteFill, zIndex: 3 },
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
  list: { paddingHorizontal: TICKET_MARGIN, paddingTop: 6, paddingBottom: 16, gap: TICKET_GAP },
  below: { gap: 14, paddingHorizontal: 4, paddingTop: 2 },
  /** Boş bilet yeri. */
  empty: {
    minHeight: 146,
    marginHorizontal: -4,
    marginTop: -2,
    paddingHorizontal: 20,
    paddingVertical: 14,
    justifyContent: 'center',
    gap: 6,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.switchOffOnBg,
    borderRadius: 14,
  },
  emptyTitle: { fontSize: 23, letterSpacing: -0.3, color: colors.white },
  emptyText: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.muted },
  note: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.muted },
  demo: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  demoTitle: { fontSize: 17, color: colors.white },
  footer: { zIndex: 2, paddingHorizontal: 16, paddingTop: 10 },
  /** Listenin üstüne biner, yerini kaydırmaz. */
  undo: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: -54,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    borderRadius: 12,
    backgroundColor: colors.slot,
  },
  undoText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.white },
  undoButton: { height: 48, paddingHorizontal: 18, justifyContent: 'center' },
  undoAction: { fontSize: 16, color: colors.ticket },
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
