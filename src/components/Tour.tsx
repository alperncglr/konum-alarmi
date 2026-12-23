import { memo, useCallback, useEffect, useState } from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { easeOut } from '../motion';
import { colors, fonts } from '../theme';
import { CLOSED_TICKET, onMap, SPOTS, spots, type TourStep } from '../tour';
import { Button, Perforation, Title } from './ui';

const DIM = 'rgba(10,14,26,0.74)';
const MARGIN = 16;
/** Açıklama kutusunun en çok kaplayacağı yükseklik. */
const CARD_SPACE = 210;
/** Bilet kesme sayfasının inip yerine oturması. */
const PAGE_MS = 1050;
const STEP_MS = 60;

const cardIn = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: 10 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }] },
  },
  animationDuration: 260,
  animationTimingFunction: easeOut,
} as const;

const FADE_MS = 240;
const fade = (from: number, to: number) =>
  ({
    animationName: { from: { opacity: from }, to: { opacity: to } },
    animationDuration: FADE_MS,
    animationTimingFunction: 'linear',
    animationFillMode: 'both',
  }) as const;
const fadeIn = fade(0, 1);
const fadeOut = fade(1, 0);

/** İçine konduğu öğeyi turda aydınlanabilir yapar. */
export function TourSpot({ step }: { step: TourStep }) {
  const ref = useCallback(
    (view: ViewInstance | null) => {
      if (!view) return;
      spots.set(step, view);
      return () => {
        if (spots.get(step) === view) spots.delete(step);
      };
    },
    [step],
  );
  return <View ref={ref} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />;
}

type Hole = { x: number; y: number; width: number; height: number; radius: number; index: number };

const roundedRect = ({ x, y, width: w, height: h, radius: r }: Hole) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}` +
  `h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/**
 * Bir adımın karartması. Bir kez çizilir, adım değişince yalnızca saydamlığı oynar: ekran boyu bir şekli
 * her karede yeniden çizmek telefonu kastırır.
 */
const Shade = memo(function Shade({ hole, leaving }: { hole: Hole | null; leaving: boolean }) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  if (reduced && leaving) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        !hole && { backgroundColor: DIM },
        !reduced && (leaving ? fadeOut : fadeIn),
      ]}
    >
      {hole && (
        <Svg width={width} height={height}>
          <Path d={`M0 0H${width}V${height}H0z${roundedRect(hole)}`} fill={DIM} fillRule="evenodd" />
          <Path d={roundedRect(hole)} fill="none" stroke={colors.white} strokeWidth={3} />
        </Svg>
      )}
    </Animated.View>
  );
});

type Props = {
  steps: TourStep[];
  /** İlk bilet açık mı? */
  activeTicket: boolean;
  onStep: (step: TourStep) => void;
  onEnd: () => void;
};

/** Ekranı karartıp her adımda tek bir yeri aydınlatan tanıtım. Bilet kesme sayfasına kendisi geçer. */
export default function Tour({ steps, activeTicket, onStep, onEnd }: Props) {
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  // Sondaki şimdiki karartma, varsa önceki de altında silinir.
  const [shades, setShades] = useState<{ id: number; hole: Hole | null }[]>([{ id: 0, hole: null }]);
  const setHole = (hole: Hole | null) =>
    setShades((all) => [all[all.length - 1], { id: all[all.length - 1].id + 1, hole }]);
  const { hole } = shades[shades.length - 1];
  const step = steps[index];
  const last = index === steps.length - 1;
  const entersMap = onMap(step) && (index === 0 || !onMap(steps[index - 1]));

  useEffect(() => {
    onStep(step);
    if (entersMap) setHole(null);
    const id = setTimeout(
      () =>
        spots.get(step)?.measureInWindow((x, y, width, height) => {
          const { pad, radius, round } = SPOTS[step];
          if (round) {
            const d = Math.min(round, width, height);
            setHole({
              x: x + (width - d) / 2,
              y: y + (height - d) / 2,
              width: d,
              height: d,
              radius: d / 2,
              index,
            });
          } else
            setHole({
              x: x - pad,
              y: y - pad,
              width: width + pad * 2,
              height: height + pad * 2,
              radius,
              index,
            });
        }),
      entersMap ? PAGE_MS : STEP_MS,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onEnd();
      return true;
    });
    const state = AppState.addEventListener('change', (s) => s === 'background' && onEnd());
    return () => {
      back.remove();
      state.remove();
    };
  }, [onEnd]);

  // Yeni adımın yeri ölçülmeden ilerlenmez: art arda dokunuş adım atlamasın.
  const ready = hole?.index === index;
  const next = () => {
    if (!ready) return;
    if (last) onEnd();
    else setIndex(index + 1);
  };

  const bottom = hole ? hole.y + hole.height + 12 : 0;
  const below = !!hole && bottom + CARD_SPACE < screen.height - insets.bottom;
  const { title, text } = step === 'ticket' && !activeTicket ? CLOSED_TICKET : SPOTS[step];
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={onEnd}>
      <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={next} />
      {shades.map((shade, i) => (
        <Shade key={shade.id} hole={shade.hole} leaving={i < shades.length - 1} />
      ))}
      {hole && ready && (
        <Animated.View
          key={index}
          style={[
            styles.card,
            below ? { top: bottom } : { bottom: Math.max(insets.bottom + 8, screen.height - hole.y + 12) },
            !reduced && cardIn,
          ]}
        >
          <View style={styles.words} accessibilityLiveRegion="polite">
            <Title style={styles.title}>{title}</Title>
            <Title style={styles.text}>{text}</Title>
          </View>
          <Perforation length={screen.width - MARGIN * 2} />
          <View style={styles.foot}>
            <Title style={styles.count}>
              {index + 1} / {steps.length}
            </Title>
            {!last && (
              <Button onPress={onEnd} faceStyle={styles.close}>
                <Title style={styles.action}>Kapat</Title>
              </Button>
            )}
            <Button onPress={next} faceStyle={styles.next}>
              <Title style={[styles.action, { color: colors.white }]}>{last ? 'Anladım' : 'İleri'}</Title>
            </Button>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: MARGIN,
    right: MARGIN,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  words: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14, gap: 4 },
  title: { fontFamily: fonts.black, fontSize: 22, lineHeight: 27, letterSpacing: -0.4 },
  text: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 23 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 18, padding: 10 },
  count: { flex: 1, fontFamily: fonts.regular, fontSize: 16 },
  close: { height: 44, justifyContent: 'center', paddingHorizontal: 14 },
  next: {
    height: 44,
    minWidth: 92,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 11,
    backgroundColor: colors.ink,
  },
  action: { fontSize: 16 },
});
