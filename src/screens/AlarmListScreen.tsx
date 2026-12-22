import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { distanceMeters, formatDistance } from '../geo';
import { deleteAlarm, loadAlarms, saveAlarms } from '../storage';
import { requestLocationPermissions, syncTracking } from '../tracking';
import { triggerAlarm } from '../alarm';
import { IS_EXPO_GO, type Settings } from '../settings';
import type { Alarm } from '../types';

type Props = {
  settings: Settings | null;
  onChangeSettings: (s: Settings) => void;
  onNew: () => void;
  onEdit: (alarm: Alarm) => void;
  onTestRing: () => void;
};

export default function AlarmListScreen({ settings, onChangeSettings, onNew, onEdit, onTestRing }: Props) {
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null);

  const refresh = useCallback(async () => setAlarms(await loadAlarms()), []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000); // arka plan görevi bir alarmı kapatmış olabilir
    return () => clearInterval(id);
  }, [refresh]);

  // Ön plandayken mesafeyi canlı göster.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      const { granted } = await Location.getForegroundPermissionsAsync();
      if (!granted) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
        (loc) => setHere(loc.coords),
      );
    })().catch(() => {});
    return () => sub?.remove();
  }, []);

  const toggle = async (alarm: Alarm, active: boolean) => {
    if (active) {
      const perm = await requestLocationPermissions();
      if (perm === 'no-foreground') {
        Alert.alert('Konum izni gerekli', 'Alarmın çalışması için konum iznini vermelisin.');
        return;
      }
    }
    const next = alarms.map((a) => (a.id === alarm.id ? { ...a, active } : a));
    setAlarms(next);
    await saveAlarms(next);
    await syncTracking();
  };

  const remove = (alarm: Alarm) => {
    Alert.alert('Alarm silinsin mi?', alarm.name, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          setAlarms(await deleteAlarm(alarm.id));
          await syncTracking();
        },
      },
    ]);
  };

  const testRing = async () => {
    await triggerAlarm({
      id: 'test',
      name: 'Test alarmı',
      latitude: 0,
      longitude: 0,
      radius: 0,
      active: false,
      createdAt: Date.now(),
    });
    onTestRing();
  };

  const anyActive = alarms.some((a) => a.active);
  const demo = settings?.demoMode ?? false;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Konum Alarmı</Text>
        <Text style={styles.subtitle}>
          {!anyActive
            ? 'Bir hedef seç, yaklaşınca seni uyandırayım.'
            : demo
              ? 'Takip açık. Demo modunda: uygulamayı açık bırak, ekran kapanmaz.'
              : 'Takip açık. Telefonu kilitleyip uyuyabilirsin.'}
        </Text>
      </View>

      <View style={styles.settingRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.settingTitle}>Demo modu</Text>
          <Text style={styles.settingSub}>
            {IS_EXPO_GO
              ? 'Expo Go arka plan konumunu desteklemiyor, bu yüzden hep açık. Alarm sadece uygulama ekranı açıkken çalışır.'
              : 'Alarm sadece uygulama ekranı açıkken çalışır, arka plan izni istenmez.'}
          </Text>
        </View>
        <Switch
          value={demo}
          disabled={IS_EXPO_GO || !settings}
          onValueChange={(v) => {
            if (settings) onChangeSettings({ ...settings, demoMode: v });
          }}
        />
      </View>

      <FlatList
        data={alarms}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Henüz alarm yok.</Text>
            <Text style={styles.emptySub}>Aşağıdaki butonla haritadan bir hedef seç.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const dist = here ? distanceMeters(here, item) : null;
          return (
            <Pressable style={styles.card} onPress={() => onEdit(item)} onLongPress={() => remove(item)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.cardSub}>
                  Yarıçap {formatDistance(item.radius)}
                  {dist !== null ? ` · ${formatDistance(dist)} uzakta` : ''}
                </Text>
                <Text style={styles.cardHint}>Düzenlemek için dokun, silmek için basılı tut</Text>
              </View>
              <Switch value={item.active} onValueChange={(v) => toggle(item, v)} />
            </Pressable>
          );
        }}
      />

      <View style={styles.footer}>
        <Pressable style={[styles.button, styles.secondary]} onPress={testRing}>
          <Text style={styles.secondaryText}>Sesi dene</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.primary]} onPress={onNew}>
          <Text style={styles.primaryText}>+ Yeni alarm</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  title: { fontSize: 28, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 15, color: '#475569', marginTop: 4 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FEF3C7',
  },
  settingTitle: { fontSize: 16, fontWeight: '700', color: '#78350F' },
  settingSub: { fontSize: 13, color: '#92400E', marginTop: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  emptyText: { fontSize: 18, fontWeight: '600', color: '#334155' },
  emptySub: { fontSize: 15, color: '#64748B', textAlign: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 14,
    padding: 16,
    gap: 12,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  cardSub: { fontSize: 14, color: '#475569', marginTop: 2 },
  cardHint: { fontSize: 12, color: '#94A3B8', marginTop: 4 },
  footer: { flexDirection: 'row', gap: 12, padding: 16 },
  button: { flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#2563EB' },
  primaryText: { color: 'white', fontSize: 16, fontWeight: '700' },
  secondary: { backgroundColor: '#E2E8F0' },
  secondaryText: { color: '#334155', fontSize: 16, fontWeight: '600' },
});
