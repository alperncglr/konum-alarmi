import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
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
  await saveBattery(latest.coords).catch((e) => console.warn('Takip sıklığı değiştirilemedi', e));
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

/** Hedefe uzakken GPS'i yormadan, yaklaşınca tam hassasiyetle takip. */
const PACES = {
  near: { accuracy: Location.Accuracy.High, distanceInterval: 15 },
  far: { accuracy: Location.Accuracy.Balanced, distanceInterval: 300 },
} as const;
type Pace = keyof typeof PACES;
/** En yakın çemberin kenarına bu kadar kala tam hassasiyete geçilir (metre). */
const FAR_FROM = 6000;
/** Sınırda gidip gelirken sürekli değişmesin. */
const FAR_AGAIN = 7000;
/** Uygulama arka planda yeniden başlatıldıysa bilinmez. */
let pace: Pace | null = null;

/** Konumun hata payı da hesaba katılır: şüphede kalınca hassas takip sürer. */
async function saveBattery(coords: { latitude: number; longitude: number; accuracy: number | null }) {
  // Android arka plandayken takibin ayarını değiştirtmiyor; orada hep hassas kalır.
  if (Platform.OS !== 'ios') return;
  const active = (await loadAlarms()).filter((a) => a.active);
  if (active.length === 0) return;
  const gap = Math.min(...active.map((a) => distanceMeters(coords, a) - a.radius)) - (coords.accuracy ?? 0);
  const next: Pace = gap > (pace === 'far' ? FAR_FROM : FAR_AGAIN) ? 'far' : 'near';
  if (next !== pace) await startTracking(next);
}

export async function startTracking(next: Pace = 'near'): Promise<void> {
  const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  if (started && (next === pace || Platform.OS !== 'ios')) return;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    ...PACES[next],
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
  pace = next;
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
