import { AppState, Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { getRinging, setRinging } from './storage';
import type { Alarm } from './types';

export const ALARM_CHANNEL_ID = 'konum-alarmi-v1';
const REPEAT_COUNT = 10; // iOS bildirim sesi en fazla 30 sn, o yüzden 30 sn arayla tekrar
const REPEAT_SECONDS = 30;
const NOTIFICATION_ID_PREFIX = 'konum-alarm-';

const alarmSound = require('../assets/alarm.wav');

let player: AudioPlayer | null = null;
let keepPlaying: ReturnType<typeof setInterval> | null = null;

/** Uygulama açılışında bir kez çağrılır. */
export async function setupNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ALARM_CHANNEL_ID, {
      name: 'Konum alarmı',
      description: 'Hedefe vardığında çalan alarm',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'alarm.wav',
      vibrationPattern: [0, 800, 400, 800, 400, 800],
      enableVibrate: true,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
      },
    });
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const res = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return res.granted;
}

/**
 * Sesi çalmaya başlar; sessiz modda da çalar, kulaklık takılıysa kulaklıktan gelir.
 *
 * iOS, arka plandaki uygulamanın başkasının müziğini durdurmasına izin vermiyor: 'doNotMix' orada hata
 * verir ve alarm hiç duyulmaz. Arka planda müziği kısıp üstüne çalıyoruz, uygulama öne gelince
 * bu işlev yeniden çağrılır ve müzik tamamen durur.
 */
export async function startAlarmSound(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode:
        Platform.OS === 'ios' && AppState.currentState !== 'active' ? 'duckOthers' : 'doNotMix',
    });
    if (!player) player = createAudioPlayer(alarmSound);
    player.loop = true;
    player.volume = 1.0;
    player.play();
    // Kulaklık çıkınca ya da araya arama girince ses duruyor; alarm susturulana kadar yeniden başlat.
    keepPlaying ??= setInterval(() => {
      if (player && !player.playing) player.play();
    }, 2000);
  } catch (e) {
    console.warn('Alarm sesi başlatılamadı', e);
  }
  Vibration.vibrate([0, 800, 400], true);
}

export function stopAlarmSound(): void {
  if (keepPlaying) clearInterval(keepPlaying);
  keepPlaying = null;
  try {
    player?.pause();
    player?.remove();
  } catch {
    // zaten durmuş olabilir
  }
  player = null;
  Vibration.cancel();
}

/** Hedef çembere girildiğinde arka plan görevinden çağrılır. */
export async function triggerAlarm(alarm: Alarm): Promise<void> {
  const already = await getRinging();
  if (already) return;
  await setRinging({ alarmId: alarm.id, alarmName: alarm.name, radius: alarm.radius, startedAt: Date.now() });

  // Önce bildirimler: uygulama askıya alınsa bile ses ve titreşim gelir.
  for (let i = 0; i < REPEAT_COUNT; i++) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${NOTIFICATION_ID_PREFIX}${i}`,
      content: {
        title: '⏰ Uyan! Hedefe geldin',
        body: `${alarm.name} çevresine (${alarm.radius} m) girdin. Durdurmak için dokun.`,
        sound: 'alarm.wav',
        priority: Notifications.AndroidNotificationPriority.MAX,
        interruptionLevel: 'timeSensitive',
        sticky: true,
        autoDismiss: false,
        data: { alarmId: alarm.id },
      },
      trigger:
        i === 0
          ? { channelId: ALARM_CHANNEL_ID }
          : {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: i * REPEAT_SECONDS,
              channelId: ALARM_CHANNEL_ID,
            },
    });
  }

  // Sonra sürekli çalan ses (Android'de konum servisi süreci canlı tuttuğu için çalışır).
  await startAlarmSound();
}

/** Kullanıcı "Durdur"a bastığında. */
export async function dismissAlarm(): Promise<void> {
  stopAlarmSound();
  await setRinging(null);
  for (let i = 0; i < REPEAT_COUNT; i++) {
    await Notifications.cancelScheduledNotificationAsync(`${NOTIFICATION_ID_PREFIX}${i}`).catch(() => {});
  }
  await Notifications.dismissAllNotificationsAsync().catch(() => {});
}
