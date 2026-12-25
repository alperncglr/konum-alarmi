import { useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import { easeOut } from '../motion';
import { colors } from '../theme';
import { LiveCircle, usesLiveCircle } from './LiveCircle';
import type { TicketMapProps } from './ticketMapTypes';
import { Pin, PIN_HEIGHT, PIN_WIDTH } from './ui';

/** Pin yukarıdan düşüp zıplar. */
const pinDrop: CSSAnimationKeyframes = {
  '0%': { transform: [{ translateY: -190 }, { scaleX: 1 }, { scaleY: 1 }] },
  '60%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
  '72%': { transform: [{ translateY: 0 }, { scaleX: 1.2 }, { scaleY: 0.78 }] },
  '86%': { transform: [{ translateY: -10 }, { scaleX: 0.95 }, { scaleY: 1.06 }] },
  '100%': { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
};

/** Bilet kesme ekranının haritası: Apple Haritalar. Android'inki `TicketMap.android.tsx`. */
export default function TicketMap(props: TicketMapProps) {
  const { ref, initial, point, live, reduced } = props;
  const map = useRef<MapView>(null);
  useImperativeHandle(ref, () => ({
    moveTo: (center, delta) =>
      map.current?.animateToRegion({ ...center, latitudeDelta: delta, longitudeDelta: delta }, 500),
    pointFor: (coord) =>
      map.current?.pointForCoordinate(coord) ?? Promise.reject(new Error('Harita hazır değil')),
  }));
  return (
    <MapView
      ref={map}
      style={styles.map}
      initialRegion={{ ...initial.center, latitudeDelta: initial.delta, longitudeDelta: initial.delta }}
      onRegionChangeComplete={props.onCenter}
      onMapReady={props.onReady}
      showsUserLocation
      showsMyLocationButton={false}
      onPress={(e) => props.onPress(e.nativeEvent.coordinate)}
      onLongPress={(e) => props.onPress(e.nativeEvent.coordinate)}
    >
      {point && usesLiveCircle && (
        <Marker coordinate={point} anchor={{ x: 0.5, y: 0.5 }} zIndex={0} tappable={false}>
          <LiveCircle meters={live.meters} scale={live.scale} visible={live.phase !== 'idle'} />
        </Marker>
      )}
      {point && live.phase !== 'live' && (
        <Circle
          center={point}
          radius={props.radius}
          strokeColor={colors.ink}
          fillColor={colors.pinFill}
          strokeWidth={2.5}
        />
      )}
      {point && (
        <Marker
          key={props.pinKey}
          coordinate={point}
          zIndex={1}
          draggable
          anchor={{ x: 0.5, y: 1 }}
          centerOffset={{ x: 0, y: -PIN_HEIGHT / 2 }}
          tracksViewChanges={props.pinMoving}
          onDragEnd={(e) => props.onPinMoved(e.nativeEvent.coordinate)}
        >
          <Animated.View
            style={[
              styles.pin,
              !reduced && {
                animationName: pinDrop,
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
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  pin: { width: PIN_WIDTH, height: PIN_HEIGHT, transformOrigin: 'center bottom' },
});
