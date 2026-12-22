import type { CSSAnimationKeyframes } from 'react-native-reanimated';
import { cubicBezier } from 'react-native-reanimated';
import { easeIn, easeOut, springy } from './motion';
import { colors } from './theme';

/**
 * Açılış: biletler destede yelpaze gibi açılır, listedeki yerlerine dizilir; en alttaki boş bilet
 * "Yeni bilet kes" düğmesine dönüşür. Hareketler gerçek biletlerin kendi yerlerine göre
 * hesaplanır, bu yüzden bitiş yeri her ekranda tutar.
 */
export const DECK_SIZE = 3;
export const BUTTON_HEIGHT = 58;
const TICKET_HEIGHT = 146;

/** Saniye cinsinden zamanlar. */
const SPREAD = 0.45;
const SPREAD_END = 0.85;
const DEAL = 1.4;
const FOLD = 1.3;
const FOLD_END = 1.58;
const MORPH = 0.7;

/** Biletler başlığa taşmasın diye yaylanması az. */
const settle = cubicBezier(0.3, 1.16, 0.5, 1);
const morphEase = cubicBezier(0.6, -0.12, 0.2, 1.1);

type Easing = ReturnType<typeof cubicBezier>;
type Step = [at: number, style: object, easing?: Easing];

function animation(steps: Step[]) {
  const total = steps[steps.length - 1][0];
  const frames: Record<string, object> = {};
  for (const [at, style, easing] of steps) {
    frames[`${+((at / total) * 100).toFixed(3)}%`] = easing
      ? { ...style, animationTimingFunction: easing }
      : style;
  }
  return {
    animationName: frames as CSSAnimationKeyframes,
    animationDuration: `${total}s` as const,
    animationTimingFunction: 'linear' as const,
    animationFillMode: 'both' as const,
  };
}

const at = (translateX: number, translateY: number, scale: number, rotate: number) => ({
  transform: [{ translateX }, { translateY }, { scale }, { rotate: `${rotate}deg` }],
});

type Screen = { height: number; top: number; bottom: number };

/** `tickets`: destedeki kayıtlı bilet sayısı (en çok DECK_SIZE). */
export function openingMotion(tickets: number, screen: Screen) {
  const deck = screen.height * 0.51;
  const enter = screen.height * 0.62;
  const buttonY = screen.height - screen.bottom - BUTTON_HEIGHT;
  const empty = tickets === 0;
  const scale = tickets > 1 ? 0.8 : 0.84;
  const [dx, dy, angle] = tickets > 1 ? [18, 32, 9] : empty ? [20, 34, 13] : [24, 44, 14];
  // Hiç bilet yoksa üç boş bilet açılır; varsa destenin sonunda tek boş bilet durur.
  const middle = empty ? 1 : tickets / 2;
  const spread = (i: number, y: number) =>
    at((i - middle) * dx, y + (i - middle) * dy, scale, (i - middle) * angle);
  const arrive = (y: number): Step[] => [
    [0, at(0, y + enter, scale, 0), easeOut],
    [SPREAD, at(0, y, scale, 0), springy],
  ];

  const deal = Array.from({ length: tickets }, (_, i) => {
    const y = deck - (screen.top + i * (TICKET_HEIGHT + 12));
    const start = DEAL + i * 0.09;
    return animation([
      ...arrive(y),
      [SPREAD_END, spread(i, y)],
      [start, spread(i, y), settle],
      [start + 0.55, at(0, 0, 1, 0)],
    ]);
  });

  /** Boş destede arkada kalan iki bilet; öndekinin altında toplanıp kaybolur. */
  const folded = empty
    ? [2, 1].map((i) =>
        animation([
          ...arrive(deck).map(([t, s, e]): Step => [t, { ...s, opacity: 1 }, e]),
          [SPREAD_END, { ...spread(i, deck), opacity: 1 }],
          [FOLD, { ...spread(i, deck), opacity: 1 }, easeOut],
          [FOLD_END, { ...at(0, deck, scale, 0), opacity: 1 }],
          [FOLD_END + 0.02, { ...at(0, deck, scale, 0), opacity: 0 }],
        ]),
      )
    : [];

  const start = empty ? FOLD_END : DEAL;
  const end = start + MORPH;
  const y = deck - buttonY;
  const paper = { height: TICKET_HEIGHT, backgroundColor: empty ? colors.ticket : colors.ticketLight };
  const self = empty ? 0 : tickets;
  const morph = animation([
    ...arrive(y).map(([t, s, e]): Step => [t, { ...s, ...paper }, e]),
    [SPREAD_END, { ...spread(self, y), ...paper }],
    ...(empty ? [[FOLD, { ...spread(self, y), ...paper }, easeOut] as Step] : []),
    [start, { ...(empty ? at(0, y, scale, 0) : spread(self, y)), ...paper }, morphEase],
    [end, { ...at(0, 0, 1, 0), height: BUTTON_HEIGHT, backgroundColor: colors.pink }],
  ]);

  const after = (delay: number, from: object, to: object, duration: number, easing: Easing) => ({
    animationName: { from, to } as CSSAnimationKeyframes,
    animationDuration: `${duration}s` as const,
    animationDelay: `${start + delay}s` as const,
    animationTimingFunction: easing,
    animationFillMode: 'both' as const,
  });

  return {
    deal,
    folded,
    morph,
    perforation: after(0, { transform: [{ scaleY: 1 }] }, { transform: [{ scaleY: 0 }] }, 0.3, easeIn),
    holeTop: after(0, { transform: [{ translateY: 0 }] }, { transform: [{ translateY: -14 }] }, 0.3, easeOut),
    holeBottom: after(0, { transform: [{ translateY: 0 }] }, { transform: [{ translateY: 14 }] }, 0.3, easeOut),
    plus: after(
      0.3,
      { opacity: 0, transform: [{ scale: 0 }, { rotate: '-180deg' }] },
      { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
      0.42,
      springy,
    ),
    label: after(
      0.34,
      { opacity: 0, transform: [{ translateX: -14 }] },
      { opacity: 1, transform: [{ translateX: 0 }] },
      0.36,
      easeOut,
    ),
    /** Liste başlığının belirmeye başladığı ve açılışın bittiği an (ms). */
    revealAt: (start + 0.3) * 1000,
    doneAt: (end + 0.15) * 1000,
  };
}

export type OpeningMotion = ReturnType<typeof openingMotion>;
