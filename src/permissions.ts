import { Alert, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { getSettings } from './settings';

/** Alarmın çalmasını engelleyen ilk eksik izin. */
export type MissingPermission = 'location' | 'background' | 'notifications';

export const PERMISSION_TEXT: Record<MissingPermission, { title: string; text: string }> = {
  location: {
    title: 'Konum izni kapalı',
    text: 'Nerede olduğunu göremediğim için alarm çalamaz. Ayarlar’dan konuma izin ver.',
  },
  background: {
    title: 'Konum izni “Her Zaman” değil',
    text:
      Platform.OS === 'android'
        ? 'Telefon kilitliyken seni uyandıramam. Ayarlar’da Konum izni için “Her zaman izin ver”i seç.'
        : 'Telefon kilitliyken seni uyandıramam. Ayarlar’da Konum için “Her Zaman”ı seç.',
  },
  notifications: {
    title: 'Bildirimler kapalı',
    text: 'Telefon kilitliyken alarmı göremez ve duymayabilirsin. Ayarlar’dan bildirimlere izin ver.',
  },
};

export async function missingPermission(): Promise<MissingPermission | null> {
  if (!(await Location.getForegroundPermissionsAsync()).granted) return 'location';
  // Demo modunda uygulama hep ekranda: arka plan konumu ve bildirim gerekmez.
  if ((await getSettings()).demoMode) return null;
  if (!(await Location.getBackgroundPermissionsAsync()).granted) return 'background';
  if (!(await Notifications.getPermissionsAsync()).granted) return 'notifications';
  return null;
}

export const openPermissionSettings = () => Linking.openSettings().catch(() => {});

export function warnMissing(missing: MissingPermission) {
  const { title, text } = PERMISSION_TEXT[missing];
  Alert.alert(title, text, [
    { text: 'Şimdi değil', style: 'cancel' },
    { text: 'Ayarları aç', onPress: openPermissionSettings },
  ]);
}
