import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { distanceMeters } from './geo';
import { loadAlarms, saveAlarms } from './storage';
import { triggerAlarm } from './alarm';
import { getSettings } from './settings';

export const LOCATION_TASK = 'konum-alarmi-location-task';

type LocationTaskData = { locations: Location.LocationObject[] };

/**
 * Arka plan görevi. Modülün en üst seviyesinde tanımlanmalı (index.ts bu dosyayı import eder),
 * yoksa uygulama arka planda uyandırıldığında görev bulunamaz.
 *
 * İşletim sisteminin hazır geofence API'si yerine sürekli konum güncellemesi + kendi mesafe
 * hesabımızı kullanıyoruz: Android/iOS geofence'leri 100-200 m altındaki çemberlerde güvenilir
 * değil ve tetiklenmesi dakikalarca gecikebiliyor. 50 m gibi küçük yarıçaplar için bu daha sağlam.
 */
TaskManager.defineTask<LocationTaskData>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('Konum görevi hatası', error.message);
    return;
  }
  const latest = data?.locations?.[data.locations.length - 1];
  if (!latest) return;
  await checkPosition(latest.coords);
});

export async function checkPosition(coords: { latitude: number; longitude: number }) {
  const alarms = await loadAlarms();
  const active = alarms.filter((a) => a.active);
  if (active.length === 0) {
    await stopTracking().catch(() => {});
    return;
  }

  const hit = active.find((a) => distanceMeters(coords, a) <= a.radius);
  if (!hit) return;

  // Alarm bir kez çalar, sonra kapanır. Listeden tekrar açılabilir.
  await saveAlarms(alarms.map((a) => (a.id === hit.id ? { ...a, active: false } : a)));
  await triggerAlarm(hit);

  if (!alarms.some((a) => a.active && a.id !== hit.id)) await stopTracking().catch(() => {});
}

export type PermissionResult = 'ok' | 'no-foreground' | 'no-background';

export async function requestLocationPermissions(): Promise<PermissionResult> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return 'no-foreground';
  // Demo modunda (ve Expo Go'da) arka plan izni istenmez: Expo Go'nun Info.plist'inde bu izin
  // metni olmadığı için iOS istek anında hata veriyor.
  if ((await getSettings()).demoMode) return 'ok';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (!bg.granted) return 'no-background';
  return 'ok';
}

export async function startTracking(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) return;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    distanceInterval: 15,
    timeInterval: 5000,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Konum alarmı açık',
      notificationBody: 'Hedefe yaklaşınca seni uyandıracağım.',
      notificationColor: '#2563EB',
      killServiceOnDestroy: false,
    },
  });
}

export async function stopTracking(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/**
 * Aktif alarm varsa arka plan takibini açar, yoksa kapatır.
 * Demo modunda arka plan takibi hiç açılmaz; takibi App.tsx'teki ön plan izleyicisi yapar.
 */
export async function syncTracking(): Promise<void> {
  const alarms = await loadAlarms();
  if ((await getSettings()).demoMode) {
    await stopTracking().catch(() => {});
    return;
  }
  if (alarms.some((a) => a.active)) {
    const bg = await Location.getBackgroundPermissionsAsync();
    if (bg.granted) await startTracking();
  } else {
    await stopTracking();
  }
}
