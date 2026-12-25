import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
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

/** Kullanıcının yeri. İzin bu ekran açıkken verilebilir: izin penceresi kapanınca yeniden bakar. */
function useHere() {
  const [here, setHere] = useState<LatLng | null>(null);
  useEffect(() => {
    let closed = false;
    let watching = false;
    let stop: (() => void) | undefined;
    const watch = async () => {
      if (watching || !(await Location.getForegroundPermissionsAsync()).granted || watching || closed) return;
      watching = true;
      const sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 10 },
        ({ coords }) => setHere(coords),
      );
      if (closed) sub.remove();
      else stop = () => sub.remove();
    };
    const tryWatch = () => void watch().catch(() => (watching = false));
    tryWatch();
    const state = AppState.addEventListener('change', (next) => next === 'active' && tryWatch());
    return () => {
      closed = true;
      stop?.();
      state.remove();
    };
  }, []);
  return here;
}

/** Bilet kesme ekranının haritası: MapLibre ve OpenFreeMap. */
export default function TicketMap(props: TicketMapProps) {
  const { ref, initial, point, reduced } = props;
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const here = useHere();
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

  // Harita, üstündeki işarete dokunulunca da kayıyor. Bu yüzden pinin tam üstünde, haritanın dışında
  // görünmez bir pin durur: parmağı o yakalar, sürüklenirken görünen de odur.
  const [dragging, setDragging] = useState(false);
  const spot = useSharedValue<{ x: number; y: number } | null>(null);
  const moved = useSharedValue({ x: 0, y: 0 });
  const locate = useCallback(async () => {
    if (!point || !map.current) return;
    const [x, y] = await map.current.project([point.longitude, point.latitude]);
    moved.value = { x: 0, y: 0 };
    spot.value = { x, y };
  }, [point, moved, spot]);
  // Panel açılınca harita küçülür, pin de ekranda yer değiştirir; harita bunu kayma saymaz.
  const [size, setSize] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => locate().catch(() => {}), 60);
    return () => clearTimeout(id);
  }, [locate, size]);
  const putDown = async (x: number, y: number) => {
    const coord = await map.current?.unproject([x, y]).catch(() => null);
    if (coord) props.onPinMoved(toLatLng([coord[0], coord[1]]));
    setTimeout(() => setDragging(false), HANDOVER_MS);
  };
  const drag = usePanGesture({
    onActivate: () => {
      scheduleOnRN(setDragging, true);
    },
    onUpdate: (e) => {
      moved.value = { x: e.translationX, y: e.translationY };
    },
    onDeactivate: () => {
      if (spot.value) scheduleOnRN(putDown, spot.value.x + moved.value.x, spot.value.y + moved.value.y);
    },
  });
  const handle = useAnimatedStyle(() => ({
    // Harita kayarken pinin yeri bilinmez, tutamaç ekranın dışında bekler.
    transform: [
      { translateX: spot.value ? spot.value.x + moved.value.x - PIN_WIDTH / 2 : -1000 },
      { translateY: spot.value ? spot.value.y + moved.value.y - PIN_HEIGHT : -1000 },
    ],
  }));

  return (
    <View style={styles.map} onLayout={(e) => setSize(e.nativeEvent.layout.height)}>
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
        onRegionWillChange={() => {
          spot.value = null;
        }}
        onRegionDidChange={(e) => {
          props.onCenter(toLatLng(e.nativeEvent.center));
          locate().catch(() => {});
        }}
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
        {here && (
          <GeoJSONSource id="here" data={{ type: 'Point', coordinates: [here.longitude, here.latitude] }}>
            <Layer
              id="here-dot"
              type="circle"
              paint={{
                'circle-radius': 7,
                'circle-color': '#1E88E5',
                'circle-stroke-color': colors.white,
                'circle-stroke-width': 3,
              }}
            />
          </GeoJSONSource>
        )}
        {point && (
          <Marker
            key={props.pinKey}
            id="alarm-pin"
            lngLat={[point.longitude, point.latitude]}
            anchor="bottom"
          >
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
          </Marker>
        )}
      </Map>
      {point && (
        <GestureDetector gesture={drag}>
          <Animated.View collapsable={false} style={[styles.pin, styles.handle, handle]}>
            {/* Saydam bir görünüm dokunulmaz sayılır: gizlenen, tutamacın içidir. */}
            <View style={{ opacity: dragging ? 1 : 0 }}>
              <Pin />
            </View>
          </Animated.View>
        </GestureDetector>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  pin: { width: PIN_WIDTH, height: PIN_HEIGHT, transformOrigin: 'center bottom' },
  handle: { position: 'absolute', left: 0, top: 0 },
});
