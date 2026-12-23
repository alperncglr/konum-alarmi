import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import * as Location from 'expo-location';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { distanceMeters } from '../geo';
import {
  arrange,
  deleteAlarm,
  loadAlarms,
  loadStarts,
  markTourSeen,
  saveAlarms,
  saveStarts,
  startKey,
  tourSeen,
  type Starts,
} from '../storage';
import { requestLocationPermissions, syncTracking } from '../tracking';
import { requestNotificationPermission, triggerAlarm } from '../alarm';
import {
  missingPermission,
  openPermissionSettings,
  PERMISSION_TEXT,
  warnMissing,
  type MissingPermission,
} from '../permissions';
import { IS_EXPO_GO, STORE_BUILD, type Settings } from '../settings';
import { colors, fonts } from '../theme';
import { easeOut, springy, useSequence } from '../motion';
import { Button, Icon, Title, Toggle } from '../components/ui';
import { OpeningScene, ReturnScene } from '../components/Opening';
import Ticket, {
  rowTops,
  SORT_MS,
  TICKET_MARGIN,
  useRowPosition,
  type TicketEffect,
} from '../components/Ticket';
import TicketMenu, { type Anchor } from '../components/TicketMenu';
import { openingEnd, popIn } from '../opening';
import { TourSpot } from '../components/Tour';
import type { TourStep } from '../tour';
import type { Alarm } from '../types';

/** Başka bir ekrandan dönüldüğünde listede oynatılacak hareket. */
export type ListEvent = { id: string; type: 'created' | 'edited' | 'rang'; at: number };

type Props = {
  settings: Settings | null;
  onChangeSettings: (s: Settings) => void;
  /** Harita ekranı üstteyken liste aşağıda, ekranın dışında durur. */
  away: boolean;
  /** 1 iken liste yerinde, 0 iken ekranın altında. Harita ekranı yönetir. */
  slide: SharedValue<number>;
  event: ListEvent | null;
  /** Uygulama yeni açıldıysa rota ve pin hareketini oynatır. */
  opening: boolean;
  onNew: () => void;
  onEdit: (alarm: Alarm) => void;
  onTestRing: () => void;
  /** Tanıtım turunun o anki adımı. */
  tour: TourStep | null;
  onTour: (first: Alarm | undefined) => void;
};

/** Açılışta sırayla zıplayan biletler; ekranda görünmeyenler sonuncuyla birlikte gelir. */
const MAX_POPS = 5;
const UNDO_MS = 5000;
const NOTICE_MS = 2500;
const BLINK = {
  animationName: {
    '0%': { opacity: 0.8, transform: [{ scale: 0.9 }] },
    '70%': { opacity: 0, transform: [{ scale: 1.7 }] },
    '100%': { opacity: 0, transform: [{ scale: 1.7 }] },
  },
  animationDuration: 1800,
  animationIterationCount: 'infinite',
  animationTimingFunction: easeOut,
} as const;
const UNDO_IN = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: 24 }, { scale: 0.9 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  },
  animationDuration: 400,
  animationTimingFunction: springy,
} as const;
/** Listenin üstündeki başlığın yüksekliği. */
const HEADER = 56;
/** Expo Go'nun sağ üstteki dişli düğmesiyle çakışmasın. */
const HEADER_END = IS_EXPO_GO ? 68 : 9;

const sameTickets = (a: Alarm[], b: Alarm[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i].id && x.active === b[i].active);
const sameOrder = (a: Alarm[], b: Alarm[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id);
const byId = (a: Alarm, b: Alarm) => (a.id < b.id ? -1 : 1);

export default function AlarmListScreen(props: Props) {
  const { settings, onChangeSettings, away, slide, event, opening, onNew, onEdit, onTestRing, tour, onTour } =
    props;
  const insets = useSafeAreaInsets();
  const { after, reduced } = useSequence();
  const scroll = useRef<ScrollViewInstance>(null);
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null);
  const [effects, setEffects] = useState<Record<string, TicketEffect>>({});
  const [sorting, setSorting] = useState(false);
  const shown = useRef<Alarm[]>([]);
  /** Sil ve Yıldızla düğmeleri açık duran bilet. */
  const [openId, setOpenId] = useState<string | null>(null);
  /** ••• menüsü açık bilet ve düğmesinin yeri. */
  const [menu, setMenu] = useState<{ id: string; anchor: Anchor } | null>(null);
  const [tearingId, setTearingId] = useState<string | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [undo, setUndo] = useState<{ alarm: Alarm; index: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Yolculuğu denenen bilet. */
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [starts, setStarts] = useState<Starts | null>(null);
  const [missing, setMissing] = useState<MissingPermission | null>(null);
  const screen = useWindowDimensions();
  const [fits, setFits] = useState(true);
  const heights = useRef({ view: 0, content: 0 });
  const measure = (h: Partial<typeof heights.current>) => {
    Object.assign(heights.current, h);
    setFits(heights.current.content <= heights.current.view);
  };
  // Açılış: kayıtlı biletler okununca oynar, kaç öge zıplayacağı böylece bilinir.
  // Uygulama arkadayken 'away', dönünce kısa açılış 'back'.
  const [phase, setPhase] = useState<'wait' | 'play' | 'away' | 'back' | 'done'>(
    opening && !reduced ? 'wait' : 'done',
  );
  const bottomSpace = Math.max(insets.bottom, 16) + 8;

  const awayRef = useRef(away);
  useEffect(() => {
    awayRef.current = away;
  }, [away]);
  // İnen bilet alta varınca liste tam ekranın altında kalır; hep onun önünden gider.
  const pushed = useAnimatedStyle(() => ({
    transform: [{ translateY: (screen.height - insets.top - HEADER) * (1 - slide.value) }],
  }));

  /** Listeyi yeniler; sırası değişen biletler yeni yerine kayarak gider. */
  const show = useCallback((next: Alarm[]) => {
    const before = shown.current;
    shown.current = next;
    setAlarms(next);
    if (!sameTickets(before, next)) setSorting(sameOrder([...before].sort(byId), [...next].sort(byId)));
  }, []);

  const refresh = useCallback(async () => {
    const next = await loadAlarms();
    show(next);
    setLoaded(true);
    return next;
  }, [show]);

  useEffect(() => {
    refresh().finally(() => setPhase((p) => (p === 'wait' ? 'play' : p)));
    // Arka plan görevi bir alarmı kapatmış olabilir. Harita açıkken bekler: yeni bilet liste dönünce düşsün.
    const id = setInterval(() => !awayRef.current && refresh(), 3000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (phase !== 'play' && phase !== 'back') return;
    const id = setTimeout(() => setPhase('done'), openingEnd(MAX_POPS + 5, phase === 'back'));
    return () => clearTimeout(id);
  }, [phase]);

  // Uygulama kapanmadan arkaya geçtiyse dönünce kısa açılış oynar. Harita açıkken kaldığı yerden sürer.
  useEffect(() => {
    if (reduced) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !awayRef.current) {
        setMenu(null);
        setPreviewId(null);
        setPhase('away');
      } else if (state === 'active') setPhase((p) => (p === 'away' ? 'back' : p));
    });
    return () => sub.remove();
  }, [reduced]);

  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(id);
  }, [undo]);

  useEffect(() => {
    if (!away) return;
    setOpenId(null);
    setMenu(null);
    setUndo(null);
    setNotice(null);
    setPreviewId(null);
  }, [away]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(id);
  }, [notice]);

  const checkPermissions = useCallback(() => {
    missingPermission()
      .then(setMissing)
      .catch(() => {});
  }, []);
  // Ayarlar'dan dönünce, demo modu değişince ve haritadan yeni bilet gelince yeniden bak.
  useEffect(() => {
    if (away) return;
    checkPermissions();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && checkPermissions());
    return () => sub.remove();
  }, [away, settings, checkPermissions]);

  const play = useCallback(
    (next: Record<string, TicketEffect>, ms: number) => {
      setEffects(next);
      after(ms, () => setEffects((current) => (current === next ? {} : current)));
    },
    [after],
  );

  useEffect(() => {
    if (!event) return;
    refresh().then(() => {
      if (event.type === 'rang') {
        play({ [event.id]: 'off' }, 500);
        return;
      }
      if (event.type === 'created') scroll.current?.scrollTo({ y: 0, animated: false });
      play({ [event.id]: 'new' }, 1100);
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

  useEffect(() => {
    loadStarts().then(setStarts);
  }, []);
  // Otobüs, takip başladığından beri hedefe en uzak noktadan yola çıkmış sayılır.
  useEffect(() => {
    if (!here || !starts || !loaded) return;
    const next: Starts = {};
    for (const a of alarms) {
      if (a.active) next[startKey(a)] = Math.max(starts[startKey(a)] ?? 0, distanceMeters(here, a));
    }
    const keys = Object.keys(next);
    if (keys.length === Object.keys(starts).length && keys.every((k) => next[k] === starts[k])) return;
    setStarts(next);
    saveStarts(next).catch(() => {});
  }, [here, alarms, starts, loaded]);

  const toggle = async (alarm: Alarm, active: boolean) => {
    setPreviewId(null);
    if (active) {
      const perm = await requestLocationPermissions();
      if (perm === 'no-foreground') {
        warnMissing('location');
        checkPermissions();
        return;
      }
      if (!settings?.demoMode) await requestNotificationPermission();
      const lack = await missingPermission();
      setMissing(lack);
      if (lack) warnMissing(lack);
    }
    const next = arrange(alarms.map((a) => (a.id === alarm.id ? { ...a, active } : a)));
    show(next);
    play({ [alarm.id]: active ? 'on' : 'off' }, SORT_MS);
    await saveAlarms(next);
    await syncTracking();
  };

  const star = (alarm: Alarm) => {
    setOpenId(null);
    // Yıldız, bilet yerine oturunca basılır.
    after(280, async () => {
      const next = arrange(
        (await loadAlarms()).map((a) => (a.id === alarm.id ? { ...a, starred: !alarm.starred } : a)),
      );
      await saveAlarms(next);
      show(next);
      play({ [alarm.id]: 'star' }, SORT_MS);
    });
  };

  const remove = async (alarm: Alarm) => {
    const index = alarms.findIndex((a) => a.id === alarm.id);
    const next = await deleteAlarm(alarm.id);
    show(next);
    setOpenId(null);
    setTearingId(null);
    setUndo({ alarm, index });
    await syncTracking();
  };

  const restore = async () => {
    if (!undo) return;
    setUndo(null);
    const list = await loadAlarms();
    list.splice(undo.index, 0, undo.alarm);
    const next = arrange(list);
    await saveAlarms(next);
    show(next);
    play({ [undo.alarm.id]: 'new' }, 1100);
    await syncTracking();
  };

  /** Yolculuk denemesi bitince alarm da denenir; bilet geçerli kalır. */
  const endPreview = async (alarm: Alarm) => {
    await triggerAlarm({ ...alarm, id: 'test' });
    onTestRing();
    setPreviewId(null);
  };

  const testRing = async () => {
    setPreviewId(null);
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

  const [seen, setSeen] = useState(true);
  useEffect(() => {
    tourSeen()
      .then(setSeen)
      .catch(() => {});
  }, []);
  const startTour = () => {
    setSeen(true);
    markTourSeen().catch(() => {});
    setPreviewId(null);
    setUndo(null);
    setNotice(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
    onTour(alarms[0]);
  };
  // Tur bu adımdayken ilk bilet kendisi kayıp Sil ve Yıldızla'yı gösterir.
  const firstId = alarms[0]?.id;
  useEffect(() => {
    if (tour !== 'swipe' || !firstId) return;
    setOpenId(firstId);
    return () => setOpenId(null);
  }, [tour, firstId]);

  const anyActive = alarms.some((a) => a.active);
  // Biletlerin altındaki bölüm de onlarla birlikte kayar.
  const tops = rowTops(alarms);
  const rowsEnd = useRowPosition(tops[alarms.length], sorting, phase !== 'done');
  const rowsHeight = useAnimatedStyle(() => ({ height: Math.max(0, rowsEnd.value) }));
  // Görünümler hep aynı düzende çizilir, sırayı `index` belirler: yer değiştirirken yeniden kurulmazlar.
  const rows = alarms.map((alarm, i) => ({ alarm, i })).sort((a, b) => byId(a.alarm, b.alarm));
  const menuAlarm = menu && alarms.find((a) => a.id === menu.id);
  // Başlık, "Alarmı dene" ve "i" dar ekranda sığmazsa yalnızca zil kalır.
  const compact = screen.width - 16 - HEADER_END < 326;
  const demo = settings?.demoMode ?? false;
  // Biletlerden biri açıkken başka bir yere dokunmak yalnızca onu kapatır.
  const closing = (action: () => void) => (openId ? setOpenId(null) : action());
  const pops = Math.min(Math.max(alarms.length, 1), MAX_POPS);
  const pop = (i: number) => (phase === 'play' || phase === 'back' ? popIn(i, phase === 'back') : undefined);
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
        <Animated.View style={pop(0)}>
          <Title style={styles.title} accessibilityRole="header">
            Biletlerim
          </Title>
        </Animated.View>
        <Animated.View style={[styles.tools, pop(1)]}>
          <View>
            <Button
              onPress={() => closing(testRing)}
              faceStyle={styles.test}
              accessibilityLabel="Alarmı dene"
            >
              <Icon name="bell" size={compact ? 26 : 18} color={colors.white} />
              {!compact && <Title style={styles.testText}>Alarmı dene</Title>}
            </Button>
            <TourSpot step="test" />
          </View>
          <Button
            onPress={() => closing(startTour)}
            faceStyle={styles.info}
            accessibilityLabel="Uygulamayı tanıt"
          >
            {!seen && !reduced && <Animated.View style={[styles.blink, BLINK]} />}
            <Icon name="info" size={30} color={colors.white} weight={2} />
          </Button>
        </Animated.View>
      </Animated.View>

      <Animated.View style={[styles.flex, fits && styles.overflowing, pushed]}>
        <ScrollView
          ref={scroll}
          // Liste ekrana sığıyorsa kopan parçalar kenarından kesilmeden uçar.
          style={[styles.flex, fits && styles.overflowing]}
          onLayout={(e) => measure({ view: e.nativeEvent.layout.height })}
          onContentSizeChange={(_, h) => measure({ content: h })}
          onScrollBeginDrag={() => setOpenId(null)}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        >
          {missing && anyActive && phase !== 'wait' && (
            <Animated.View style={pop(1)}>
              <View style={styles.warning} accessibilityLiveRegion="polite">
                <Title style={styles.warningTitle}>{PERMISSION_TEXT[missing].title}</Title>
                <Title style={styles.warningText}>{PERMISSION_TEXT[missing].text}</Title>
                <Button
                  onPress={openPermissionSettings}
                  style={styles.warningPress}
                  faceStyle={styles.warningButton}
                >
                  <Title style={styles.warningAction}>Ayarları aç</Title>
                </Button>
              </View>
            </Animated.View>
          )}
          <Animated.View style={rowsHeight}>
            {(phase === 'wait' ? [] : rows).map(({ alarm, i }) => (
              <Ticket
                key={alarm.id}
                alarm={alarm}
                top={tops[i]}
                distance={here ? distanceMeters(here, alarm) : null}
                start={starts?.[startKey(alarm)] ?? null}
                preview={previewId === alarm.id}
                onPreview={() => closing(() => setPreviewId((id) => (id === alarm.id ? null : alarm.id)))}
                onPreviewEnd={() => endPreview(alarm)}
                effect={effects[alarm.id]}
                inTour={i === 0}
                sorting={sorting}
                entrance={pop(2 + Math.min(i, MAX_POPS - 1))}
                open={openId === alarm.id}
                onOpenChange={(open) => setOpenId((id) => (open ? alarm.id : id === alarm.id ? null : id))}
                onMenu={(anchor) => closing(() => setMenu({ id: alarm.id, anchor }))}
                tearing={tearingId === alarm.id}
                onPress={() => closing(() => onEdit(alarm))}
                onToggle={(v) => closing(() => toggle(alarm, v))}
                onStar={() => star(alarm)}
                onDelete={() => remove(alarm)}
                onLocked={() => setNotice('Silmek için önce yıldızını kaldır')}
              />
            ))}
          </Animated.View>

          <View style={styles.below}>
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
                  {' Silmek ya da yıldızlamak için bileti sağa kaydır ya da ••• düğmesine bas.'}
                </Title>
              </Animated.View>
            )}
            {!STORE_BUILD && (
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
            )}
          </View>
        </ScrollView>
      </Animated.View>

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
        {notice && (
          <Animated.View
            key={notice}
            style={[styles.undo, !reduced && UNDO_IN]}
            accessibilityLiveRegion="polite"
          >
            <Title style={styles.undoText} numberOfLines={1}>
              {notice}
            </Title>
          </Animated.View>
        )}
        {undo && !notice && (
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
          <TourSpot step="new" />
        </Animated.View>
      </Animated.View>

      {menuAlarm && menu && (
        <TicketMenu
          alarm={menuAlarm}
          anchor={menu.anchor}
          onClose={closeMenu}
          onStar={() => {
            setMenu(null);
            star(menuAlarm);
          }}
          onEdit={() => {
            setMenu(null);
            onEdit(menuAlarm);
          }}
          onDelete={() => {
            setMenu(null);
            setTearingId(menuAlarm.id);
          }}
        />
      )}
      {(phase === 'away' || phase === 'back') && (
        <ReturnScene width={screen.width} height={screen.height} playing={phase === 'back'} />
      )}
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
    paddingRight: HEADER_END,
    paddingTop: 6,
    paddingBottom: 4,
  },
  title: { fontFamily: fonts.black, fontSize: 32, lineHeight: 40, letterSpacing: -0.8, color: colors.white },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  test: {
    height: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  info: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  blink: { position: 'absolute', width: 30, height: 30, borderRadius: 15, backgroundColor: colors.ticket },
  testText: { fontSize: 15, color: colors.white },
  list: { paddingHorizontal: TICKET_MARGIN, paddingTop: 6, paddingBottom: 16 },
  warning: {
    marginBottom: 12,
    padding: 16,
    paddingBottom: 14,
    gap: 4,
    borderRadius: 14,
    backgroundColor: colors.pink,
  },
  warningTitle: { fontSize: 18 },
  warningText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20 },
  warningPress: { alignSelf: 'flex-start', marginTop: 8 },
  warningButton: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.ink,
  },
  warningAction: { fontSize: 15, color: colors.white },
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
