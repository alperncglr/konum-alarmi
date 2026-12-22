import { useEffect } from 'react';
import * as Location from 'expo-location';
import { useKeepAwake } from 'expo-keep-awake';
import { checkPosition } from './tracking';

type Props = { onCheck: () => void };

/**
 * Demo modunda konumu sadece uygulama açıkken izler. Ekranın kendiliğinden kapanmaması için
 * ekranı uyanık tutar. Görünür bir şey çizmez.
 */
export default function DemoWatcher({ onCheck }: Props) {
  useKeepAwake('konum-alarmi-demo');

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted || cancelled) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 3000 },
        async (loc) => {
          await checkPosition(loc.coords);
          onCheck();
        },
      );
      if (cancelled) sub.remove();
    })().catch((e) => console.warn('Demo konum takibi başlatılamadı', e));
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [onCheck]);

  return null;
}
