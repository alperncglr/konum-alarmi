import { cubicBezier, type CSSAnimationKeyframes } from 'react-native-reanimated';
import { easeIn, easeOut, springy } from './motion';

/**
 * Açılış: küçük bilet noktalı rotayı izler, vardığı yere pin düşer, pinin değdiği noktadan büyüyen
 * daire ekranı kaplar ve listenin ögeleri tek tek zıplayarak gelir. Zamanlar saniye cinsindendir.
 */
const ROUTE_START = 0.1;
const ROUTE_END = 2.25;
/** Bundan sonraki her şey biletin varışına göre ayarlı; rotayı yavaşlatmak gerisini bozmaz. */
const LETTERS = ROUTE_END + 0.05;
const COVER_START = ROUTE_END + 1.05;
const COVER_END = ROUTE_END + 1.55;
const POP_GAP = 0.045;
const POP = 0.45;

type Easing = ReturnType<typeof cubicBezier> | 'linear';
type Step = [at: number, style: object, easing?: Easing];

export function animation(steps: Step[]) {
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

/**
 * Arka plandan dönünce açılışın yalnızca sonu oynar: pin zıplayıp gider, daire büyür, ögeler gelir.
 * Aynı hareketler, rota atlanacak kadar öne alınmıştır.
 */
const SKIPPED = ROUTE_END + 0.85;

/** Listenin `i`. ögesinin, daire ekranı kapladıktan sonra yerinde zıplayarak gelişi. */
export function popIn(i: number, short = false) {
  return {
    animationName: {
      from: { opacity: 0, transform: [{ scale: 0.35 }] },
      to: { opacity: 1, transform: [{ scale: 1 }] },
    } as CSSAnimationKeyframes,
    animationDuration: `${POP}s` as const,
    animationDelay: `${COVER_END - (short ? SKIPPED : 0) + i * POP_GAP}s` as const,
    animationTimingFunction: springy,
    animationFillMode: 'both' as const,
  };
}

export type Entrance = ReturnType<typeof popIn>;

/** `items` öge zıplayınca açılışın bittiği an (ms). */
export const openingEnd = (items: number, short = false) =>
  (COVER_END - (short ? SKIPPED : 0) + items * POP_GAP + POP) * 1000;

type Point = { x: number; y: number };

/** 390x844'lük çizimdeki rota, art arda üç eğri. */
const ROUTE: Point[][] = [
  [
    { x: 60, y: 640 },
    { x: 60, y: 520 },
    { x: 330, y: 600 },
    { x: 318, y: 470 },
  ],
  [
    { x: 318, y: 470 },
    { x: 306, y: 340 },
    { x: 90, y: 430 },
    { x: 120, y: 330 },
  ],
  [
    { x: 120, y: 330 },
    { x: 150, y: 230 },
    { x: 195, y: 260 },
    { x: 195, y: 236 },
  ],
];

const bezier = (a: number, b: number, c: number, d: number, t: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;

/** Yavaş kalkıp yavaş duran bilet: cubic-bezier(.45, 0, .5, 1), t anındaki yol oranı. */
function travelled(t: number) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (bezier(0, 0.45, 0.5, 1, mid) < t) lo = mid;
    else hi = mid;
  }
  return bezier(0, 0, 1, 1, lo);
}

const pinAway = (height: number) => (-300 * height) / 844;
const pinAt = (translateY: number, scaleX = 1, scaleY = 1) => ({
  transform: [{ translateY }, { scaleX }, { scaleY }],
});
/** Pin çöküp yukarı fırlar, daire onun kalktığı yerden büyür. */
const pinLeaves = (height: number, skipped = 0): Step[] => [
  [ROUTE_END + 0.95 - skipped, pinAt(0), springy],
  [ROUTE_END + 1.09 - skipped, pinAt(0, 1.2, 0.75), easeIn],
  [ROUTE_END + 1.27 - skipped, pinAt(pinAway(height))],
];

/** Pinin değdiği noktadan büyüyüp ekranı kaplayan daire. */
function coverScene(width: number, height: number, start: number, end: number) {
  const target = { x: width / 2, y: (236 * height) / 844 };
  const radius = Math.hypot(Math.max(target.x, width - target.x), Math.max(target.y, height - target.y)) + 8;
  const cover = animation([
    [0, { opacity: 0, transform: [{ scale: 0.001 }] }],
    [start, { opacity: 0, transform: [{ scale: 0.001 }] }],
    [start + 0.01, { opacity: 1, transform: [{ scale: 0.001 }] }, easeIn],
    [end, { opacity: 1, transform: [{ scale: 1 }] }],
  ]);
  /** Daire ekranı kapladığı an sahne kalkar, altındaki liste görünür. */
  const scene = animation([
    [0, { opacity: 1 }],
    [end, { opacity: 1 }],
    [end + 0.01, { opacity: 0 }],
  ]);
  return { target, radius, cover, scene };
}

export const returnScene = (width: number, height: number) => ({
  ...coverScene(width, height, COVER_START - SKIPPED, COVER_END - SKIPPED),
  pin: animation([[0, pinAt(0)], ...pinLeaves(height, SKIPPED)]),
});

export function openingScene(width: number, height: number) {
  const sx = width / 390;
  const sy = height / 844;
  // Rotayı eşit aralıklı noktalara böl.
  const points: (Point & { at: number })[] = [];
  let length = 0;
  for (const [a, b, c, d] of ROUTE) {
    for (let i = points.length ? 1 : 0; i <= 80; i++) {
      const x = bezier(a.x, b.x, c.x, d.x, i / 80) * sx;
      const y = bezier(a.y, b.y, c.y, d.y, i / 80) * sy;
      const last = points[points.length - 1];
      if (last) length += Math.hypot(x - last.x, y - last.y);
      points.push({ x, y, at: length });
    }
  }
  const along = (s: number) => {
    const i = Math.min(
      Math.max(
        points.findIndex((q) => q.at >= s),
        1,
      ),
      points.length - 1,
    );
    const a = points[i - 1];
    const b = points[i];
    const k = (s - a.at) / (b.at - a.at || 1);
    return {
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    };
  };

  const FRAMES = 44;
  const span = ROUTE_END - ROUTE_START;
  const frames: { t: number; s: number; x: number; y: number; angle: number }[] = [];
  for (let i = 0; i <= FRAMES; i++) {
    const s = travelled(i / FRAMES) * length;
    const q = along(s);
    // Açı -180/180 sınırını geçerken bilet ters dönmesin.
    const before = frames[i - 1]?.angle ?? q.angle;
    const angle = q.angle - Math.round((q.angle - before) / 360) * 360;
    frames.push({ t: ROUTE_START + (i / FRAMES) * span, s, x: q.x, y: q.y, angle });
  }
  const place = (f: (typeof frames)[number]) => ({
    transform: [{ translateX: f.x }, { translateY: f.y }, { rotate: `${f.angle}deg` }],
  });
  const lastFrame = frames[FRAMES];
  const vehicle = animation([
    [0, { ...place(frames[0]), opacity: 1 }],
    ...frames.map((f): Step => [f.t, { ...place(f), opacity: 1 }]),
    [ROUTE_END + 0.03, { ...place(lastFrame), opacity: 0 }],
  ]);

  const step = 16 * sx;
  const dots = Array.from({ length: Math.floor(length / step) + 1 }, (_, i) => {
    const s = i * step;
    const next = frames.findIndex((f) => f.s >= s);
    const a = frames[Math.max(next - 1, 0)];
    const b = frames[Math.max(next, 0)];
    const k = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    return { ...along(s), delay: a.t + (b.t - a.t) * k };
  });

  const away = pinAway(height);
  const pin = animation([
    [0, pinAt(away)],
    [ROUTE_END - 0.33, pinAt(away), cubicBezier(0.5, 0, 0.9, 0.6)],
    [ROUTE_END, pinAt(0)],
    [ROUTE_END + 0.08, pinAt(0, 1.25, 0.72), easeOut],
    [ROUTE_END + 0.25, pinAt(-30 * sx, 0.95, 1.06), cubicBezier(0.42, 0, 1, 1)],
    [ROUTE_END + 0.4, pinAt(0)],
    [ROUTE_END + 0.46, pinAt(0, 1.1, 0.9)],
    [ROUTE_END + 0.55, pinAt(0)],
    ...pinLeaves(height),
  ]);

  const ring = (from: number) =>
    animation([
      [0, { opacity: 0, transform: [{ scale: 0.001 }] }],
      [from, { opacity: 0, transform: [{ scale: 0.001 }] }],
      [from + 0.01, { opacity: 1, transform: [{ scale: 0.001 }] }, easeOut],
      [from + 0.8, { opacity: 0, transform: [{ scale: 1.5 }] }],
    ]);

  const letter = (row: number, i: number) => ({
    animationName: {
      from: { opacity: 0, transform: [{ translateY: 50 * sx }, { scale: 0.4 }, { rotate: '14deg' }] },
      to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '0deg' }] },
    } as CSSAnimationKeyframes,
    animationDuration: '0.38s' as const,
    animationDelay: `${LETTERS + row * 0.15 + i * 0.04}s` as const,
    animationTimingFunction: springy,
    animationFillMode: 'both' as const,
  });

  const { target, radius, cover, scene } = coverScene(width, height, COVER_START, COVER_END);

  return {
    sx,
    sy,
    start: points[0],
    target,
    radius,
    dots,
    vehicle,
    pin,
    rings: [ring(ROUTE_END + 0.01), ring(ROUTE_END + 0.41)],
    letter,
    cover,
    scene,
  };
}
