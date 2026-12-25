import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  UserLocation,
  type CameraRef,
  type MapRef,
} from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type CSSAnimationKeyframes,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { circlePolygon } from '../geo';
import { easeOut } from '../motion';
import { colors } from '../theme';
import type { LatLng, TicketMapProps } from './ticketMapTypes';
import { Pin, PIN_HEIGHT, PIN_WIDTH } from './ui';

/** Ücretsiz, anahtar istemeyen OpenStreetMap haritası. */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
/** Sürüklenen pin bırakılınca, haritadaki pin yeni yerine geçene kadar ekranda kalır. */
const HANDOVER_MS = 80;

/** Harita işaretin dışına taşanı kırpar, o yüzden pin yukarıdan düşmez, yerinde büyür. */
const pinGrow: CSSAnimationKeyframes = {
  '0%': { transform: [{ scaleX: 0.1 }, { scaleY: 0.1 }] },
  '60%': { transform: [{ scaleX: 1 }, { scaleY: 1 }] },
  '75%': { transform: [{ scaleX: 1 }, { scaleY: 0.8 }] },
  '100%': { transform: [{ scaleX: 1 }, { scaleY: 1 }] },
};

const toBounds = ({ latitude, longitude }: LatLng, delta: number): [number, number, number, number] => [
  longitude - delta / 2,
  latitude - delta / 2,
  longitude + delta / 2,
  latitude + delta / 2,
];
const toLatLng = ([longitude, latitude]: [number, number]): LatLng => ({ latitude, longitude });

/** İzin bu ekran açıkken verilebilir: izin penceresi kapanınca yeniden bakar. */
function useLocationGranted() {
  const [granted, setGranted] = useState(false);
  useEffect(() => {
    const check = () =>
      Location.getForegroundPermissionsAsync()
        .then((p) => setGranted(p.granted))
        .catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => sub.remove();
  }, []);
  return granted;
}

/** Bilet kesme ekranının haritası: MapLibre ve OpenFreeMap. */
export default function TicketMap(props: TicketMapProps) {
  const { ref, initial, point, reduced } = props;
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const granted = useLocationGranted();
  useImperativeHandle(ref, () => ({
    moveTo: (center, delta) =>
      camera.current?.fitBounds(toBounds(center, delta), { duration: 500, easing: 'ease' }),
    pointFor: async (coord) => {
      if (!map.current) throw new Error('Harita hazır değil');
      const [x, y] = await map.current.project([coord.longitude, coord.latitude]);
      return { x, y };
    },
  }));

  const circle = useMemo(() => point && circlePolygon(point, props.radius), [point, props.radius]);

  // Harita işareti kendi sınırında kırpar: sürüklenirken haritanın üstünde ayrı bir pin gezer.
  const [dragging, setDragging] = useState(false);
  const from = useRef<[number, number] | null>(null);
  const origin = useSharedValue({ x: 0, y: 0 });
  const moved = useSharedValue({ x: 0, y: 0 });
  const held = useRef(false);
  const pickUp = async () => {
    if (!point) return;
    from.current = null;
    held.current = true;
    const at = await map.current?.project([point.longitude, point.latitude]);
    // Pin ölçülürken bırakılmış olabilir.
    if (!at || !held.current) return;
    from.current = [at[0], at[1]];
    origin.value = { x: at[0], y: at[1] };
    setDragging(true);
  };
  const putDown = async (x: number, y: number) => {
    const at = from.current;
    from.current = null;
    held.current = false;
    if (at) {
      const coord = await map.current?.unproject([at[0] + x, at[1] + y]).catch(() => null);
      if (coord) props.onPinMoved(toLatLng([coord[0], coord[1]]));
    }
    setTimeout(() => setDragging(false), HANDOVER_MS);
  };
  const drag = usePanGesture({
    onActivate: () => {
      moved.value = { x: 0, y: 0 };
      scheduleOnRN(pickUp);
    },
    onUpdate: (e) => {
      moved.value = { x: e.translationX, y: e.translationY };
    },
    onFinalize: () => {
      scheduleOnRN(putDown, moved.value.x, moved.value.y);
    },
  });
  const carried = useAnimatedStyle(() => ({
    transform: [
      { translateX: origin.value.x + moved.value.x - PIN_WIDTH / 2 },
      { translateY: origin.value.y + moved.value.y - PIN_HEIGHT },
    ],
  }));

  return (
    <View style={styles.map}>
      <Map
        ref={map}
        style={styles.map}
        mapStyle={MAP_STYLE}
        // Bilet inerken ve yırtılırken harita da kayıp döner; SurfaceView bunu yapamaz.
        androidView="texture"
        logo={false}
        compass={false}
        touchRotate={false}
        touchPitch={false}
        attributionPosition={{ bottom: 8, left: 8 }}
        onDidFinishLoadingStyle={props.onReady}
        onRegionDidChange={(e) => props.onCenter(toLatLng(e.nativeEvent.center))}
        onPress={(e) => props.onPress(toLatLng(e.nativeEvent.lngLat))}
        onLongPress={(e) => props.onPress(toLatLng(e.nativeEvent.lngLat))}
      >
        <Camera ref={camera} initialViewState={{ bounds: toBounds(initial.center, initial.delta) }} />
        {circle && (
          <GeoJSONSource id="alarm-circle" data={circle}>
            <Layer id="alarm-fill" type="fill" paint={{ 'fill-color': colors.pinFill }} />
            <Layer id="alarm-line" type="line" paint={{ 'line-color': colors.ink, 'line-width': 2.5 }} />
          </GeoJSONSource>
        )}
        {granted && <UserLocation />}
        {point && (
          <Marker
            key={props.pinKey}
            id="alarm-pin"
            lngLat={[point.longitude, point.latitude]}
            anchor="bottom"
          >
            <GestureDetector gesture={drag}>
              <Animated.View
                collapsable={false}
                style={[
                  styles.pin,
                  { opacity: dragging ? 0 : 1 },
                  !reduced && {
                    animationName: pinGrow,
                    animationDuration: 600,
                    animationDelay: props.pinDelay,
                    animationFillMode: 'backwards',
                    animationTimingFunction: easeOut,
                  },
                ]}
              >
                <Pin />
              </Animated.View>
            </GestureDetector>
          </Marker>
        )}
      </Map>
      {dragging && (
        <Animated.View pointerEvents="none" style={[styles.carried, carried]}>
          <Pin />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  pin: { width: PIN_WIDTH, height: PIN_HEIGHT, transformOrigin: 'center bottom' },
  carried: { position: 'absolute', left: 0, top: 0, width: PIN_WIDTH, height: PIN_HEIGHT },
});
