import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';

const SETTINGS_KEY = 'konum-alarmi/settings';

export type Settings = {
  /**
   * Demo modu: konum sadece uygulama ekranı açıkken takip edilir, arka plan izni istenmez.
   * Expo Go arka plan konumunu desteklemediği için orada her zaman açıktır.
   */
  demoMode: boolean;
};

/** Expo Go'da arka plan konum takibi mümkün değil. */
export const IS_EXPO_GO = isRunningInExpoGo();

/**
 * Mağazaya giden sürüm. Yolculuk denemesi ve Demo modu yalnızca bizim denediğimiz sürümlerde görünür.
 * `eas.json` içindeki `production` bunu açar.
 */
export const STORE_BUILD = process.env.EXPO_PUBLIC_STORE === '1';

const DEFAULTS: Settings = { demoMode: IS_EXPO_GO };

export async function getSettings(): Promise<Settings> {
  if (STORE_BUILD) return { demoMode: false };
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  const saved = raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULTS;
  return IS_EXPO_GO ? { ...saved, demoMode: true } : saved;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
