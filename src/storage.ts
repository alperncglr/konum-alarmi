import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Alarm, RingingState } from './types';

const ALARMS_KEY = 'konum-alarmi/alarms';
const RINGING_KEY = 'konum-alarmi/ringing';

/**
 * Geçerli biletler hep üstte, her grubun en başında yıldızlılar. Grup içi sıra bozulmadığı için kapatılan
 * bilet kapalıların, açılan bilet geçerlilerin arasında en yakın yere gelir.
 */
export function arrange(alarms: Alarm[]): Alarm[] {
  const group = (a: Alarm) => (a.active ? 0 : 2) + (a.starred ? 0 : 1);
  return [...alarms].sort((a, b) => group(a) - group(b));
}

export async function loadAlarms(): Promise<Alarm[]> {
  const raw = await AsyncStorage.getItem(ALARMS_KEY);
  if (!raw) return [];
  try {
    return arrange(JSON.parse(raw) as Alarm[]);
  } catch {
    return [];
  }
}

export async function saveAlarms(alarms: Alarm[]): Promise<void> {
  await AsyncStorage.setItem(ALARMS_KEY, JSON.stringify(arrange(alarms)));
}

export async function upsertAlarm(alarm: Alarm): Promise<Alarm[]> {
  const alarms = await loadAlarms();
  const idx = alarms.findIndex((a) => a.id === alarm.id);
  if (idx >= 0) alarms[idx] = alarm;
  else alarms.unshift(alarm);
  await saveAlarms(alarms);
  return alarms;
}

export async function deleteAlarm(id: string): Promise<Alarm[]> {
  const alarms = (await loadAlarms()).filter((a) => a.id !== id);
  await saveAlarms(alarms);
  return alarms;
}

export async function getRinging(): Promise<RingingState | null> {
  const raw = await AsyncStorage.getItem(RINGING_KEY);
  return raw ? (JSON.parse(raw) as RingingState) : null;
}

export async function setRinging(state: RingingState | null): Promise<void> {
  if (state) await AsyncStorage.setItem(RINGING_KEY, JSON.stringify(state));
  else await AsyncStorage.removeItem(RINGING_KEY);
}

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
