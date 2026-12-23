import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { colors, fonts } from '../theme';
import { openingScene, returnScene } from '../opening';
import { Pin, PIN_HEIGHT, PIN_WIDTH, Title } from './ui';

const RING = 240;
const dotIn = { from: { opacity: 0 }, to: { opacity: 1 } };

/** Rota, pin ve uygulama adı. Altındaki listeyi, daire ekranı kaplayana kadar örter. */
export function OpeningScene({ width, height }: { width: number; height: number }) {
  const s = useMemo(() => openingScene(width, height), [width, height]);
  const k = s.sx;
  const pin = (96 / PIN_WIDTH) * k;
  const ring = RING * k;
  const letters = { fontSize: 76 * k, lineHeight: 92 * k, letterSpacing: -4 * k };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.scene, s.scene]}>
      {s.rings.map((motion, i) => (
        <Animated.View
          key={i}
          style={[
            styles.ring,
            {
              left: s.target.x - ring / 2,
              top: s.target.y - ring / 2,
              width: ring,
              height: ring,
              borderRadius: ring / 2,
            },
            motion,
          ]}
        />
      ))}

      <View
        style={[
          styles.start,
          { left: s.start.x - 11 * k, top: s.start.y - 11 * k, width: 22 * k, height: 22 * k },
        ]}
      />
      {s.dots.map((dot, i) => (
        <Animated.View
          key={i}
          style={[
            styles.dot,
            {
              left: dot.x - 4 * k,
              top: dot.y - 3 * k,
              width: 8 * k,
              height: 6 * k,
              transform: [{ rotate: `${dot.angle}deg` }],
              animationName: dotIn,
              animationDuration: '0.05s',
              animationDelay: `${dot.delay}s`,
              animationFillMode: 'both',
            },
          ]}
        />
      ))}
      <Animated.View
        style={[
          styles.vehicle,
          {
            left: -29 * k,
            top: -18 * k,
            width: 58 * k,
            height: 36 * k,
            paddingRight: 16 * k,
            borderRadius: 7 * k,
          },
          s.vehicle,
        ]}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={{ width: 2 * k, height: 4.5 * k, backgroundColor: colors.ticket }} />
        ))}
      </Animated.View>

      {['Konum', 'Alarmı'].map((word, row) => (
        <View key={word} style={[styles.word, { left: 28 * k, bottom: (row === 0 ? 102 : 26) * s.sy }]}>
          {[...word].map((letter, i) => (
            <Animated.View key={i} style={s.letter(row, i)}>
              <Title style={[styles.letter, letters]} allowFontScaling={false}>
                {letter}
              </Title>
            </Animated.View>
          ))}
        </View>
      ))}

      <Animated.View
        style={[
          styles.cover,
          {
            left: s.target.x - s.radius,
            top: s.target.y - s.radius,
            width: s.radius * 2,
            height: s.radius * 2,
            borderRadius: s.radius,
          },
          s.cover,
        ]}
      />
      <Animated.View
        style={[
          styles.pin,
          { left: s.target.x - (PIN_WIDTH * pin) / 2, top: s.target.y - PIN_HEIGHT * pin * 0.965 },
          s.pin,
        ]}
      >
        <Pin scale={pin} />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * Arka plandan dönünce açılışın rotasız, son bölümü. `playing` değilken pin öylece durur: uygulama arkaya
 * geçerken çizilir, dönünce liste bir an görünüp kaybolmaz.
 */
export function ReturnScene({ width, height, playing }: { width: number; height: number; playing: boolean }) {
  const s = useMemo(() => returnScene(width, height), [width, height]);
  const pin = (96 / PIN_WIDTH) * (width / 390);
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.scene, styles.above, playing && s.scene]}
    >
      {playing && (
        <Animated.View
          style={[
            styles.cover,
            {
              left: s.target.x - s.radius,
              top: s.target.y - s.radius,
              width: s.radius * 2,
              height: s.radius * 2,
              borderRadius: s.radius,
            },
            s.cover,
          ]}
        />
      )}
      <Animated.View
        style={[
          styles.pin,
          { left: s.target.x - (PIN_WIDTH * pin) / 2, top: s.target.y - PIN_HEIGHT * pin * 0.965 },
          playing && s.pin,
        ]}
      >
        <Pin scale={pin} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  above: { zIndex: 3 },
  scene: { backgroundColor: colors.ticket, overflow: 'hidden' },
  ring: {
    position: 'absolute',
    borderWidth: 4,
    borderColor: colors.ink,
    backgroundColor: 'rgba(232,67,110,0.18)',
  },
  start: { position: 'absolute', borderRadius: 999, backgroundColor: colors.ink },
  dot: { position: 'absolute', borderRadius: 999, backgroundColor: colors.ink },
  vehicle: {
    position: 'absolute',
    alignItems: 'flex-end',
    justifyContent: 'space-evenly',
    backgroundColor: colors.bg,
  },
  word: { position: 'absolute', flexDirection: 'row' },
  letter: { fontFamily: fonts.black, color: colors.ink },
  cover: { position: 'absolute', backgroundColor: colors.bg },
  pin: { position: 'absolute', transformOrigin: '50% 96%' },
});
