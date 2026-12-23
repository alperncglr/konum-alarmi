import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { formatDistance } from '../geo';
import { colors, fonts } from '../theme';
import { Icon, Title } from './ui';

const BUS = 34;
const PIN = 22;
/** Denemede yolun tamamı bu sürede gidilir. */
const PREVIEW_MS = 6000;
const PREVIEW_EASING = Easing.inOut(Easing.quad);
/** Konum henüz bilinmiyorsa denemenin başladığı uzaklık (metre). */
const PREVIEW_FROM = 5000;

type Props = {
  width: number;
  /** Hedefe şu anki uzaklık (metre). */
  distance: number | null;
  /** Takip başladığından beri hedefe en uzak nokta (metre). */
  start: number | null;
  radius: number;
  /** Bilet kapanınca otobüs olduğu yerde kalır, görüntü öyle silinir. */
  active: boolean;
  /** Yola çıkmadan otobüsü sona kadar götürür. */
  preview: boolean;
  onPreviewEnd: () => void;
};

/** Kalan uzaklık ve hedefe yaklaştıkça yolda ilerleyen otobüs. */
export default function Journey({ width, distance, start, radius, active, preview, onPreviewEnd }: Props) {
  const reduced = useReducedMotion();
  const road = width - BUS - PIN - 6;
  const real =
    distance === null || start === null || start <= radius
      ? 0
      : Math.min(1, Math.max(0, (start - distance) / (start - radius)));
  const progress = useSharedValue(real);
  const [previewDistance, setPreviewDistance] = useState<number | null>(null);
  const latest = useRef({ distance, onPreviewEnd });
  latest.current = { distance, onPreviewEnd };

  useEffect(() => {
    if (!active) {
      cancelAnimation(progress);
      return;
    }
    if (preview) return;
    setPreviewDistance(null);
    progress.value = reduced ? real : withTiming(real, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [real, active, preview, reduced, progress]);

  useEffect(() => {
    if (!preview) return;
    const now = latest.current.distance;
    const from = now !== null && now > radius ? now : radius + PREVIEW_FROM;
    const began = Date.now();
    progress.value = 0;
    progress.value = withTiming(1, { duration: PREVIEW_MS, easing: PREVIEW_EASING });
    setPreviewDistance(from);
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - began) / PREVIEW_MS);
      setPreviewDistance(from + (radius - from) * PREVIEW_EASING(t));
      if (t < 1) return;
      clearInterval(id);
      latest.current.onPreviewEnd();
    }, 60);
    return () => clearInterval(id);
  }, [preview, radius, progress]);

  const bus = useAnimatedStyle(() => ({ transform: [{ translateX: progress.value * road }] }));
  const done = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, progress.value) }] }));
  const shown = previewDistance ?? distance;

  return (
    <View style={styles.box} pointerEvents="none">
      <View style={styles.far}>
        <Title style={shown === null ? styles.waiting : styles.value}>
          {shown === null ? 'Konum bekleniyor' : formatDistance(shown)}
        </Title>
        {shown !== null && <Title style={styles.unit}>uzakta</Title>}
      </View>
      <View style={styles.road}>
        <Svg style={styles.dashes} width={road + BUS / 2} height={4}>
          <Line
            x1={0}
            y1={2}
            x2={road + BUS / 2}
            y2={2}
            stroke={colors.ink}
            strokeOpacity={0.55}
            strokeWidth={3}
            strokeDasharray="7 5"
          />
        </Svg>
        <Animated.View style={[styles.done, { width: road }, done]} />
        <View style={styles.origin} />
        <View style={styles.pin}>
          <Icon name="pin" size={PIN} fill={colors.ink} />
          <View style={styles.pinHole} />
        </View>
        <Animated.View style={[styles.bus, bus]}>
          <Icon name="bus" size={20} color={colors.ticket} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, justifyContent: 'space-between' },
  far: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  value: { fontFamily: fonts.black, fontSize: 38, lineHeight: 44, letterSpacing: -1.4 },
  unit: { fontFamily: fonts.regular, fontSize: 16 },
  waiting: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 44 },
  road: { height: BUS, justifyContent: 'center' },
  dashes: { position: 'absolute', left: BUS / 2, top: BUS / 2 - 2 },
  done: {
    position: 'absolute',
    left: BUS / 2,
    height: 3,
    backgroundColor: colors.ink,
    transformOrigin: 'left center',
  },
  origin: {
    position: 'absolute',
    left: BUS / 2 - 6,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: colors.ink,
    backgroundColor: colors.ticket,
  },
  pin: { position: 'absolute', right: 0, width: PIN, height: PIN },
  pinHole: {
    position: 'absolute',
    left: PIN / 2 - 3,
    top: PIN * 0.42 - 3,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.ticket,
  },
  bus: {
    position: 'absolute',
    left: 0,
    width: BUS,
    height: BUS,
    borderRadius: BUS / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
});
