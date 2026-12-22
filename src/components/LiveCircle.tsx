import { useCallback, useRef, useState, type RefObject } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { colors } from '../theme';

const METERS_PER_DEGREE = 111320;
const PROBE_METERS = 500;
const STROKE = 2.5;
const SPRING_MS = 420;
/** Harita kendi çemberini çizene kadar canlı çember ekranda kalır, yoksa arada boşluk görünür. */
const HANDOVER_MS = 90;

/**
 * iOS'ta harita, çemberin yarıçapı her değiştiğinde onu silip baştan çizer, bu yüzden parmağı
 * geriden ve titreyerek izler. Yarıçap değişirken yerine işaret içinde bir View gösteririz.
 * Android çemberi yerinde günceller ve işaretleri resme çevirir, orada buna gerek yok.
 */
export const usesLiveCircle = Platform.OS !== 'android';

/** idle: haritanın çemberi, live: canlı çember, handover: ikisi birden. */
type Phase = 'idle' | 'live' | 'handover';

export function useLiveCircle(mapRef: RefObject<MapView | null>) {
  const meters = useSharedValue(0);
  const scale = useSharedValue(0);
  const [phase, setPhase] = useState<Phase>('idle');
  // Yeni bir hareket başlayınca öncekinin bekleyen adımlarını geçersiz kılar.
  const turn = useRef(0);

  const measure = useCallback(
    async (center: LatLng) => {
      const map = mapRef.current;
      if (!map) throw new Error('Harita hazır değil');
      const [a, b] = await Promise.all([
        map.pointForCoordinate(center),
        map.pointForCoordinate({ ...center, latitude: center.latitude + PROBE_METERS / METERS_PER_DEGREE }),
      ]);
      scale.value = Math.hypot(a.x - b.x, a.y - b.y) / PROBE_METERS;
    },
    [mapRef, scale],
  );

  /** Canlı çemberi `from` metreden başlatır. Ölçülemezse false döner, haritanın çemberi kalır. */
  const start = useCallback(
    async (center: LatLng, from: number) => {
      const mine = ++turn.current;
      meters.value = from;
      try {
        await measure(center);
      } catch {
        return false;
      }
      if (mine !== turn.current) return false;
      setPhase('live');
      return true;
    },
    [measure, meters],
  );

  /** Haritanın çemberine geri döner. Çağıran, haritanın yarıçapını aynı anda güncellemeli. */
  const finish = useCallback((then?: () => void) => {
    const mine = ++turn.current;
    setPhase((p) => (p === 'idle' ? p : 'handover'));
    setTimeout(() => {
      if (mine !== turn.current) return;
      setPhase('idle');
      then?.();
    }, HANDOVER_MS);
  }, []);

  /** Yaylanarak `to` metreye gider, yerine oturunca `then` çalışır. */
  const springTo = useCallback(
    (to: number, delay: number, then: () => void) => {
      const mine = turn.current;
      meters.value = withDelay(delay, withSpring(to, { duration: SPRING_MS, dampingRatio: 0.6 }));
      setTimeout(() => mine === turn.current && then(), delay + SPRING_MS * 1.5);
    },
    [meters],
  );

  return { meters, scale, phase, start, finish, springTo };
}

type Props = { center: LatLng; meters: SharedValue<number>; scale: SharedValue<number>; visible: boolean };

export function LiveCircle({ center, meters, scale, visible }: Props) {
  const size = useAnimatedStyle(() => {
    const d = Math.max(meters.value, 0) * scale.value * 2 + STROKE;
    return { width: d, height: d, borderRadius: d / 2, left: 1 - d / 2, top: 1 - d / 2 };
  });
  return (
    <Marker coordinate={center} anchor={{ x: 0.5, y: 0.5 }} zIndex={0} tappable={false}>
      <View style={styles.anchor} pointerEvents="none" collapsable={false} testID="live-circle">
        <Animated.View style={[styles.circle, { opacity: visible ? 1 : 0 }, size]} />
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  anchor: { width: 2, height: 2 },
  circle: {
    position: 'absolute',
    borderWidth: STROKE,
    borderColor: colors.ink,
    backgroundColor: colors.pinFill,
  },
});
