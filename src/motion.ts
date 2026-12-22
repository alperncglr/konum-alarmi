import { useCallback, useEffect, useRef, useState } from 'react';
import { cubicBezier, useReducedMotion } from 'react-native-reanimated';

/** Yay gibi biraz aşıp geri oturan eğri. */
export const springy = cubicBezier(0.34, 1.56, 0.64, 1);
/** Hızlı girip yumuşak duran eğri. */
export const easeOut = cubicBezier(0.22, 1, 0.36, 1);
/** Yavaş başlayıp hızla çıkan eğri. */
export const easeIn = cubicBezier(0.6, 0, 0.9, 0.4);

/**
 * Yeni bilet üstteki yarıktan duraklayarak iner: [geçen süre 0-1, yarıkta kalan kısım 0-1].
 * Liste de aynı adımlarla önünden itilir, bu yüzden iki ekran aynı değerleri kullanır.
 */
export const PRINT_STEPS = [
  [0, 1],
  [0.18, 0.78],
  [0.24, 0.78],
  [0.44, 0.48],
  [0.5, 0.48],
  [0.72, 0.16],
  [0.78, 0.16],
  [0.93, -0.01],
  [1, 0],
] as const;
export const PRINT_MS = 1000;
export const PRINT_DELAY = 100;
/** Geri dönerken bilet yarığa çekilir, liste de peşinden yerine çıkar. */
export const PULL_MS = 450;
export const PULL_CURVE = [0.5, 0, 0.2, 1] as const;

/**
 * Art arda oynayan adımlar için zamanlayıcı. Ekran kapanınca bekleyen adımları iptal eder.
 * Telefonda "Hareketi azalt" açıksa beklemeden çalıştırır.
 */
export function useSequence() {
  const reduced = useReducedMotion();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const after = useCallback(
    (ms: number, fn: () => void) => {
      timers.current.push(setTimeout(fn, reduced ? 0 : ms));
    },
    [reduced],
  );
  return { after, reduced };
}

/** Haritadaki çember gibi stil olmayan sayıları yay hareketiyle hedefe götürür. `instant` iken hedefi birebir izler. */
export function useSpringNumber(target: number, instant: boolean) {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  const velocity = useRef(0);

  useEffect(() => {
    if (instant) {
      current.current = target;
      velocity.current = 0;
      setValue(target);
      return;
    }
    let frame = 0;
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      let dt = Math.min(now - last, 48) / 1000;
      last = now;
      // Büyük kare atlamalarında yayın kararsızlaşmaması için küçük adımlarla ilerle.
      while (dt > 0) {
        const h = Math.min(dt, 0.008);
        velocity.current += ((target - current.current) * 260 - velocity.current * 20) * h;
        current.current += velocity.current * h;
        dt -= h;
      }
      if (Math.abs(target - current.current) < 1 && Math.abs(velocity.current) < 5) {
        current.current = target;
        velocity.current = 0;
        setValue(target);
        return;
      }
      setValue(current.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, instant]);

  /** Bir sonraki hedefe sıfırdan büyüyerek başlar. */
  const restart = useCallback(() => {
    current.current = 0;
    velocity.current = 0;
  }, []);

  return { value: Math.max(instant ? target : value, 1), restart };
}
