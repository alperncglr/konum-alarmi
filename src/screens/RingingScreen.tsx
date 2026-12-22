import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { dismissAlarm, startAlarmSound } from '../alarm';
import { formatDistance } from '../geo';
import { colors, fonts } from '../theme';
import { easeIn, easeOut, springy, useSequence } from '../motion';
import { Mono, Title } from '../components/ui';
import type { RingingState } from '../types';

type Props = {
  ringing: RingingState;
  /** Bilet uçup ekran kapanmaya başlarken. */
  onClosing: () => void;
  onClosed: () => void;
};

const TOOTH = 8;
const STUB_HEIGHT = 164;

/** Alt ya da üst kenarı testere dişli bilet parçası. İki parça birbirine geçer. */
function zigzagPath(w: number, h: number, r: number, edge: 'top' | 'bottom') {
  const n = 34;
  const x = (i: number) => (w * i) / n;
  if (edge === 'bottom') {
    let d = `M0 ${r}Q0 0 ${r} 0H${w - r}Q${w} 0 ${w} ${r}`;
    for (let i = n; i >= 0; i--) d += `L${x(i)} ${i % 2 ? h : h - TOOTH}`;
    return `${d}Z`;
  }
  let d = `M0 0`;
  for (let i = 0; i <= n; i++) d += `L${x(i)} ${i % 2 ? TOOTH : 0}`;
  return `${d}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}Z`;
}

const letterIn = {
  '0%': { opacity: 0, transform: [{ translateY: 60 }, { scale: 0.3 }, { rotate: '20deg' }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '0deg' }] },
};
const throwIn = {
  '0%': { transform: [{ translateY: -760 }, { rotate: '-26deg' }] },
  '70%': { transform: [{ translateY: 12 }, { rotate: '2deg' }] },
  '100%': { transform: [{ translateY: 0 }, { rotate: '0deg' }] },
};
const tremble = {
  '0%': { transform: [{ translateX: -2 }, { rotate: '-0.9deg' }] },
  '100%': { transform: [{ translateX: 2 }, { rotate: '0.9deg' }] },
};
const stampIn = {
  '0%': { opacity: 0, transform: [{ scale: 3.4 }, { rotate: '20deg' }] },
  '75%': { opacity: 1, transform: [{ scale: 0.9 }, { rotate: '-14deg' }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '-14deg' }] },
};
const ripple = {
  '0%': { opacity: 0.7, transform: [{ scale: 0.4 }] },
  '100%': { opacity: 0, transform: [{ scale: 1.5 }] },
};
const tearOff = {
  '0%': { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
  '35%': { transform: [{ translateX: 0 }, { translateY: 12 }, { rotate: '9deg' }] },
  '100%': { transform: [{ translateX: 50 }, { translateY: 700 }, { rotate: '38deg' }] },
};
const flyAway = {
  '0%': { transform: [{ translateY: 0 }, { rotate: '0deg' }] },
  '30%': { transform: [{ translateY: -16 }, { rotate: '-3deg' }] },
  '60%': { transform: [{ translateY: -10 }, { rotate: '-1deg' }] },
  '100%': { transform: [{ translateY: -760 }, { rotate: '-14deg' }] },
};

const SCRAPS = Array.from({ length: 12 }, (_, i) => ({
  left: 14 + i * 26,
  width: 6 + (i % 3) * 3,
  height: 5 + (i % 2) * 4,
  color: [colors.ticket, colors.pink, colors.white][i % 3],
  delay: i * 20,
  fall: {
    '0%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
    '100%': {
      opacity: 0,
      transform: [
        { translateX: ((i * 37) % 90) - 45 },
        { translateY: 60 + ((i * 53) % 110) },
        { rotate: '400deg' },
      ],
    },
  },
}));

export default function RingingScreen({ ringing, onClosing, onClosed }: Props) {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { after, reduced } = useSequence();
  const [phase, setPhase] = useState<'opening' | 'open' | 'torn' | 'closing'>('opening');

  // Uygulama bildirimden açıldıysa ses henüz çalmıyor olabilir: burada (yeniden) başlat.
  useEffect(() => {
    startAlarmSound();
    const id = requestAnimationFrame(() => setPhase((p) => (p === 'opening' ? 'open' : p)));
    return () => cancelAnimationFrame(id);
  }, []);

  const stop = () => {
    if (phase === 'torn' || phase === 'closing') return;
    dismissAlarm().catch(() => {}); // ses hemen sussun, animasyon arkadan gelsin
    setPhase('torn');
    after(800, () => {
      setPhase('closing');
      onClosing();
    });
    after(1350, onClosed);
  };

  const cardWidth = Math.min(width - 56, 360);
  const top = insets.top + 118;
  const cardHeight = Math.max(210, Math.min(346, height - top - STUB_HEIGHT - insets.bottom - 40));
  const cardPath = useMemo(() => zigzagPath(cardWidth, cardHeight, 18, 'bottom'), [cardWidth, cardHeight]);
  const stubPath = useMemo(() => zigzagPath(cardWidth, STUB_HEIGHT, 18, 'top'), [cardWidth]);

  // Kırmızı zemin, listedeki "Alarmı dene" tuşunun olduğu yerden daire olarak açılır.
  const radius = Math.hypot(width, height);
  const covered = phase === 'open' || phase === 'torn';
  const gone = phase === 'torn' || phase === 'closing';

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <Animated.View
        style={{
          position: 'absolute',
          left: width - 72 - radius,
          top: insets.top + 28 - radius,
          width: radius * 2,
          height: radius * 2,
          borderRadius: radius,
          backgroundColor: colors.alarm,
          transform: [{ scale: covered || reduced ? 1 : 0.001 }],
          transitionProperty: 'transform',
          transitionDuration: reduced ? 0 : covered ? 600 : 500,
          transitionTimingFunction: covered ? easeOut : easeIn,
        }}
      />

      {!gone &&
        !reduced &&
        [0, 750].map((delay) => (
          <Animated.View
            key={delay}
            style={[
              styles.ring,
              {
                left: width / 2 - 250,
                top: top + (cardHeight + STUB_HEIGHT) / 2 - 250,
                animationName: ripple,
                animationDuration: 1500,
                animationDelay: delay,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-out',
              },
            ]}
          />
        ))}

      <Animated.View
        accessible
        accessibilityRole="header"
        accessibilityLabel="Geldin!"
        style={[
          styles.title,
          {
            top: insets.top + 18,
            opacity: phase === 'closing' ? 0 : 1,
            transitionProperty: 'opacity',
            transitionDuration: reduced ? 0 : 200,
          },
        ]}
      >
        {[...'Geldin!'].map((c, i) => (
          <Animated.View
            key={i}
            style={
              !reduced && {
                animationName: letterIn,
                animationDuration: 500,
                animationDelay: 300 + i * 50,
                animationFillMode: 'backwards',
                animationTimingFunction: springy,
              }
            }
          >
            <Title style={styles.letter} maxFontSizeMultiplier={1}>
              {c}
            </Title>
          </Animated.View>
        ))}
      </Animated.View>

      <Animated.View
        style={[
          { position: 'absolute', top, left: (width - cardWidth) / 2, width: cardWidth },
          !reduced && {
            animationName: throwIn,
            animationDuration: 700,
            animationDelay: 250,
            animationFillMode: 'backwards',
            animationTimingFunction: easeOut,
          },
        ]}
      >
        <Animated.View
          style={
            !gone &&
            !reduced && {
              animationName: tremble,
              animationDuration: 130,
              animationDelay: 1350,
              animationIterationCount: 'infinite',
              animationDirection: 'alternate',
              animationTimingFunction: 'ease-in-out',
            }
          }
        >
          <View style={{ transform: [{ rotate: '-3deg' }] }}>
            <Animated.View
              style={[
                { height: cardHeight, padding: 24 },
                gone && {
                  animationName: flyAway,
                  animationDuration: reduced ? 1 : 850,
                  animationFillMode: 'forwards',
                  animationTimingFunction: easeOut,
                },
              ]}
            >
              <Svg style={StyleSheet.absoluteFill} width={cardWidth} height={cardHeight}>
                <Path d={cardPath} fill={colors.ticket} />
              </Svg>
              <Mono style={styles.label}>Varış</Mono>
              <Title
                style={styles.name}
                numberOfLines={cardHeight > 280 ? 3 : 2}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
              >
                {ringing.alarmName}
              </Title>
              {!!ringing.radius && (
                <View style={styles.distance}>
                  <Mono style={styles.label}>Kala</Mono>
                  <Title style={styles.distanceValue}>{formatDistance(ringing.radius)}</Title>
                </View>
              )}
              <Animated.View
                style={[
                  styles.stamp,
                  !reduced && {
                    animationName: stampIn,
                    animationDuration: 350,
                    animationDelay: 1000,
                    animationFillMode: 'backwards',
                    animationTimingFunction: 'ease-in',
                  },
                ]}
              >
                <Svg width={120} height={120} viewBox="0 0 128 128">
                  <Circle cx={64} cy={64} r={58} fill="none" stroke={colors.stamp} strokeWidth={5} />
                  <Circle cx={64} cy={64} r={48} fill="none" stroke={colors.stamp} strokeWidth={2} />
                  <SvgText
                    x={64}
                    y={73}
                    textAnchor="middle"
                    fontFamily={fonts.black}
                    fontSize={27}
                    fill={colors.stamp}
                  >
                    UYAN
                  </SvgText>
                </Svg>
              </Animated.View>
            </Animated.View>

            <View style={{ marginTop: 2 - TOOTH }}>
              <Animated.View
                style={[
                  { height: STUB_HEIGHT, transformOrigin: 'right top' },
                  gone && {
                    animationName: tearOff,
                    animationDuration: reduced ? 1 : 850,
                    animationFillMode: 'forwards',
                    animationTimingFunction: easeIn,
                  },
                ]}
              >
                <Svg style={StyleSheet.absoluteFill} width={cardWidth} height={STUB_HEIGHT}>
                  <Path d={stubPath} fill={colors.ticket} />
                </Svg>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Alarmı durdur"
                  hitSlop={{ bottom: 60, left: 28, right: 28 }}
                  onPress={stop}
                  style={styles.stub}
                >
                  <Title style={styles.stopText}>Alarmı durdur</Title>
                  <Mono style={styles.label}>Koçanı kopar</Mono>
                </Pressable>
              </Animated.View>
              {gone &&
                !reduced &&
                SCRAPS.filter((s) => s.left < cardWidth - 20).map((s) => (
                  <Animated.View
                    key={s.left}
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: -4,
                      left: s.left,
                      width: s.width,
                      height: s.height,
                      opacity: 0,
                      backgroundColor: s.color,
                      animationName: s.fall,
                      animationDuration: 800,
                      animationDelay: s.delay,
                      animationTimingFunction: 'ease-out',
                    }}
                  />
                ))}
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  ring: {
    position: 'absolute',
    width: 500,
    height: 500,
    borderRadius: 250,
    borderWidth: 26,
    borderColor: colors.alarmRing,
    opacity: 0,
  },
  title: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
  letter: { fontFamily: fonts.black, fontSize: 70, lineHeight: 84, letterSpacing: -3, color: colors.white },
  label: { fontSize: 15 },
  name: { fontFamily: fonts.black, fontSize: 46, lineHeight: 50, letterSpacing: -1.6, marginTop: 6 },
  distance: { position: 'absolute', left: 24, bottom: 28 },
  distanceValue: { fontFamily: fonts.black, fontSize: 36, lineHeight: 42 },
  stamp: { position: 'absolute', right: 14, bottom: 22, transform: [{ scale: 1 }, { rotate: '-14deg' }] },
  stub: { flex: 1, paddingTop: TOOTH, alignItems: 'center', justifyContent: 'center', gap: 4 },
  stopText: { fontFamily: fonts.black, fontSize: 32, letterSpacing: -0.6 },
});
