import {
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';
import RawMaskedView from '@react-native-masked-view/masked-view';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';
import { Icon, Star, Title } from './ui';

// Paketin tipleri React 19 ile uyuşmuyor.
const MaskedView = RawMaskedView as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

/** Parmağın yolu (pt): düğmeler açık durur, yırtılma başlar, bırakılırsa bilet atılır. */
const OPEN = 180;
const TEAR = 192;
const THROW = 250;
const THROW_MS = 720;
const BUTTON = 90;

const SETTLE = { duration: 420, dampingRatio: 0.72 } as const;

const clamp01 = (v: number) => {
  'worklet';
  return Math.max(0, Math.min(1, v));
};
/** Düğmeler açıldıktan sonra bilet parmaktan ağır gelir. */
const resist = (x: number) => {
  'worklet';
  return x < OPEN ? x : OPEN + (x - OPEN) * 0.4;
};

const TEETH = 30;
/** Yırtık çizgisinin üstünde ya da altında kalan parça. */
function tornEdge(width: number, height: number, upper: boolean) {
  const edge = Array.from({ length: TEETH + 1 }, (_, i) => {
    const y = i % 2 ? (i % 10 === 5 ? 8 : 5) : i % 10 === 0 ? -2 : -5;
    return `L${((width * i) / TEETH).toFixed(1)} ${height / 2 + y}`;
  }).join('');
  const far = upper ? 0 : height;
  return `M0 ${far}${edge}L${width} ${far}Z`;
}

/** Kopunca saçılan kâğıt kırpıntıları: [yön x, yön y, dönüş]. */
const FLIGHTS = [
  [-60, -90, 300],
  [40, -140, -400],
  [90, -60, 500],
  [-20, -160, 260],
];
const SCRAP_COLORS = [colors.ticketLight, colors.pink, colors.white];

function Scraps({ flight, progress }: { flight: number; progress: SharedValue<number> }) {
  const [dx, dy, turn] = FLIGHTS[flight];
  const fly = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: p > 0 ? 1 - p * p : 0,
      transform: [{ translateX: dx * p }, { translateY: dy * p + 260 * p * p }, { rotate: `${turn * p}deg` }],
    };
  });
  return Array.from({ length: 11 }, (_, i) => i)
    .filter((i) => i % 4 === flight)
    .map((i) => (
      <Animated.View
        key={i}
        style={[
          {
            position: 'absolute',
            left: 40 + i * 27,
            top: 66 + (i % 3) * 5,
            width: 6 + (i % 3) * 3,
            height: 5 + (i % 2) * 4,
            backgroundColor: SCRAP_COLORS[i % 3],
          },
          fly,
        ]}
      />
    ));
}

type Props = {
  width: number;
  /** Yalnızca yırtılan parçalar için; satırın yüksekliğini içindeki bilet belirler. */
  height: number;
  name: string;
  starred: boolean;
  /** Listede aynı anda yalnızca bir bilet açık durur. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Menüden silindi: bilet kaydırılmış gibi yırtılıp gider. */
  tearing: boolean;
  onStar: () => void;
  /** Bilet yırtılıp ekrandan çıktı. */
  onDelete: () => void;
  /** Yıldızlı bilet silinmeye çalışıldı. */
  onLocked: () => void;
  /** Parçalar komşu biletlerin üstünden uçsun diye. */
  onActiveChange: (active: boolean) => void;
  /** Kaydırma sürerken true: parmak kalkınca bilet ayrıca dokunulmuş sayılmasın. */
  swiping: RefObject<boolean>;
  children: ReactNode;
  /** Yırtılan iki yarıda gösterilecek kopya. */
  copy: ReactNode;
};

/**
 * Sağa kaydırınca Sil ve Yıldızla açılır ve bekler. Yıldızlı bilet silinemez: Sil kilitli görünür, bilet yırtılmadan direnir. Daha çok çekilince Sil biletin arkasından büyür,
 * bilet yırtılır; geri çekilince yırtık kapanır. Bilet yalnızca parmak sınırın ötesinde kalkınca kopup gider.
 */
export default function SwipeToTear(props: Props) {
  const {
    width,
    height,
    name,
    starred,
    open,
    onOpenChange,
    tearing,
    onStar,
    onDelete,
    onLocked,
    onActiveChange,
    swiping,
    children,
    copy,
  } = props;
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const from = useSharedValue(0);
  /** Yıldızlı bilet silme sınırına kadar çekildi. */
  const refused = useSharedValue(false);
  const dragging = useSharedValue(false);
  const thrown = useSharedValue(false);
  /** 0-1: biletin kopup ekrandan çıkışı. */
  const flight = useSharedValue(0);
  /** 0-1: Sil'in satırın sonuna kadar büyümesi. */
  const grow = useSharedValue(0);
  const bin = useSharedValue(1);
  // Parçalar ağır olduğu için yalnızca bilet hareket ederken çizilir.
  const [armed, setArmed] = useState(false);

  const begin = () => {
    swiping.current = true;
    setArmed(true);
    onActiveChange(true);
    onOpenChange(true);
  };
  const settled = (stillOpen: boolean) => {
    setTimeout(() => {
      swiping.current = false;
    }, 100);
    if (!stillOpen) onOpenChange(false);
  };
  const gone = () => onDelete();

  const settle = (to: number) => {
    'worklet';
    x.value = reduced ? to : withSpring(to, SETTLE);
  };
  const throwAway = () => {
    'worklet';
    thrown.value = true;
    if (reduced) {
      scheduleOnRN(gone);
      return;
    }
    flight.value = withTiming(1, { duration: THROW_MS, easing: Easing.linear }, (done) => {
      if (done) scheduleOnRN(gone);
    });
  };

  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      if (thrown.value) return;
      dragging.value = true;
      refused.value = false;
      // Tanınana kadar geçen yol kadar sıçramasın.
      from.value = x.value - e.translationX;
      scheduleOnRN(begin);
    },
    onUpdate: (e) => {
      if (thrown.value || !dragging.value) return;
      const to = from.value + e.translationX;
      if (starred && to > OPEN) {
        refused.value = to >= THROW;
        x.value = OPEN + Math.min(TEAR - OPEN, (to - OPEN) * 0.15);
        return;
      }
      x.value = to < 0 ? Math.max(-14, to * 0.15) : to;
    },
    onFinalize: (e) => {
      if (!dragging.value) return;
      dragging.value = false;
      if (thrown.value) return;
      // Hareketi sistem keserse (arama, bildirim paneli) parmak kalkmış sayılmaz, bilet silinmez.
      if (x.value >= THROW && !e.canceled) {
        throwAway();
        return;
      }
      if (refused.value && !e.canceled) scheduleOnRN(onLocked);
      const stay = x.value > (from.value > 60 ? 130 : 70);
      settle(stay ? OPEN : 0);
      scheduleOnRN(settled, stay);
    },
  });

  // Başka bir bilet açıldı ya da liste bu bileti kapattı / erişilebilirlikle açtı.
  useEffect(() => {
    if (dragging.value || thrown.value) return;
    if (open) {
      setArmed(true);
      onActiveChange(true);
    }
    const to = open ? OPEN : 0;
    if (Math.abs(x.value - to) > 0.5) x.value = reduced ? to : withSpring(to, SETTLE);
    if (open) return;
    const id = setTimeout(() => {
      setArmed(false);
      onActiveChange(false);
    }, 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const remove = () => {
    if (thrown.value) return;
    if (starred) {
      onLocked();
      return;
    }
    if (reduced) {
      throwAway();
      return;
    }
    x.value = withTiming(THROW, { duration: 260, easing: Easing.in(Easing.quad) }, (done) => {
      if (done && !thrown.value) throwAway();
    });
  };

  useEffect(() => {
    if (!tearing) return;
    setArmed(true);
    onActiveChange(true);
    remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tearing]);

  useAnimatedReaction(
    () => x.value > TEAR || flight.value > 0,
    (torn, before) => {
      if (torn === before || (before === null && !torn)) return;
      grow.value = withTiming(torn ? 1 : 0, { duration: 420, easing: Easing.bezier(0.4, 0.1, 0.25, 1) });
    },
  );

  // Sınır geçilince çöp kutusu büyür: parmak şimdi kalkarsa bilet silinecek.
  useAnimatedReaction(
    () => x.value >= THROW,
    (ready, before) => {
      if (ready === before || before === null) return;
      bin.value = reduced
        ? ready
          ? 1.35
          : 1
        : withSpring(ready ? 1.35 : 1, { duration: 260, dampingRatio: 0.5 });
    },
  );
  const binSize = useAnimatedStyle(() => ({ transform: [{ scale: bin.value }] }));

  const under = useAnimatedStyle(() => ({
    opacity: x.value > 0.5 ? 1 - clamp01((flight.value - 0.55) * 3) : 0,
  }));
  const pink = useAnimatedStyle(() => ({ transform: [{ translateX: resist(Math.max(0, x.value)) / 2 }] }));
  const red = useAnimatedStyle(() => {
    const half = (resist(Math.max(0, x.value)) + 1) / 2;
    return { transform: [{ translateX: half - width * 2 + grow.value * width }] };
  });
  const starButton = useAnimatedStyle(() => {
    const w = resist(Math.max(0, x.value));
    return {
      opacity: clamp01((w - 50) / 30),
      transform: [{ translateX: w * 0.75 - BUTTON / 2 + grow.value * width }],
    };
  });
  const deleteButton = useAnimatedStyle(() => {
    const w = resist(Math.max(0, x.value));
    return {
      opacity: clamp01((w - 40) / 30),
      transform: [{ translateX: (w / 4) * (1 + grow.value) - BUTTON / 2 }],
    };
  });

  // Yazılar düğmelere sığacak kadar yer açılınca belirir.
  const starLabel = useAnimatedStyle(() => ({ opacity: clamp01((x.value - 110) / 40) }));
  const deleteLabel = useAnimatedStyle(() => ({ opacity: clamp01((x.value - 60) / 30) }));

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: resist(x.value) }] }));
  const torn = (v: number) => {
    'worklet';
    return clamp01((v - TEAR) / (THROW - TEAR));
  };
  const whole = useAnimatedStyle(() => ({ opacity: armed && torn(x.value) > 0 ? 0 : 1 }));
  const pieces = useAnimatedStyle(() => ({
    opacity: torn(x.value) > 0 ? 1 - clamp01((flight.value - 0.75) * 4) : 0,
  }));
  const upper = useAnimatedStyle(() => {
    const p = flight.value;
    return {
      transform: [
        { translateX: p * 270 },
        { translateY: -190 * p + 90 * p * p },
        { rotate: `${torn(x.value) * 7 + p * 32}deg` },
      ],
    };
  });
  const lower = useAnimatedStyle(() => {
    const p = flight.value;
    return {
      transform: [
        { translateX: p * 210 },
        { translateY: -30 * p + 470 * p * p },
        { rotate: `${-torn(x.value) * 7 - p * 38}deg` },
      ],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <View>
        <Animated.View
          style={[styles.under, under]}
          pointerEvents={open ? 'auto' : 'none'}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
          <Animated.View style={[styles.layer, { width, backgroundColor: colors.pink }, pink]} />
          <Animated.View style={[styles.button, starButton]}>
            <Pressable
              style={styles.press}
              onPress={onStar}
              accessibilityRole="button"
              accessibilityLabel={starred ? `${name} yıldızını kaldır` : `${name} biletini yıldızla`}
            >
              <Star size={30} filled={starred} />
              <Animated.View style={starLabel}>
                <Title style={styles.label}>{starred ? 'Kaldır' : 'Yıldızla'}</Title>
              </Animated.View>
            </Pressable>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.layer,
              { width: width * 2, backgroundColor: starred ? colors.switchOff : colors.alarm },
              red,
            ]}
          />
          <Animated.View style={[styles.button, deleteButton]}>
            <Pressable
              style={styles.press}
              onPress={remove}
              accessibilityRole="button"
              accessibilityLabel={starred ? `${name} yıldızlı, silinemez` : `${name} biletini sil`}
            >
              <Animated.View style={binSize}>
                <Icon name={starred ? 'lock' : 'trash'} size={30} color={colors.white} />
              </Animated.View>
              <Animated.View style={deleteLabel}>
                <Title style={[styles.label, { color: colors.white }]}>Sil</Title>
              </Animated.View>
            </Pressable>
          </Animated.View>
        </Animated.View>

        <Animated.View style={slide}>
          <Animated.View style={whole}>{children}</Animated.View>
          {armed && !reduced && (
            <View
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Animated.View style={[StyleSheet.absoluteFill, pieces]}>
                {[upper, lower].map((motion, i) => (
                  <Animated.View key={i} style={[StyleSheet.absoluteFill, styles.piece, motion]}>
                    <MaskedView
                      style={{ width, height }}
                      maskElement={
                        <Svg width={width} height={height}>
                          <Path d={tornEdge(width, height, i === 0)} fill="#000" />
                        </Svg>
                      }
                    >
                      {copy}
                    </MaskedView>
                  </Animated.View>
                ))}
              </Animated.View>
              {FLIGHTS.map((_, i) => (
                <Scraps key={i} flight={i} progress={flight} />
              ))}
            </View>
          )}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  under: { position: 'absolute', top: 1, bottom: 1, left: 1, right: 1, borderRadius: 14, overflow: 'hidden' },
  layer: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  button: { position: 'absolute', left: 0, top: 0, bottom: 0, width: BUTTON },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7 },
  label: { fontSize: 15, lineHeight: 18 },
  piece: { transformOrigin: '100% 50%' },
});
