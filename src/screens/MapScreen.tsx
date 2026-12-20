import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Circle, Marker, type LatLng } from 'react-native-maps';
import Slider from '@react-native-community/slider';
import * as Location from 'expo-location';
import { formatDistance } from '../geo';
import { newId, upsertAlarm } from '../storage';
import { requestLocationPermissions, syncTracking } from '../tracking';
import { requestNotificationPermission } from '../alarm';
import type { Alarm } from '../types';

const ISTANBUL = { latitude: 41.0082, longitude: 28.9784 };
const PRESETS = [50, 100, 200, 500, 1000];
const MIN_RADIUS = 30;
const MAX_RADIUS = 3000;

type Props = {
  editing: Alarm | null;
  onDone: () => void;
  onCancel: () => void;
};

export default function MapScreen({ editing, onDone, onCancel }: Props) {
  const mapRef = useRef<MapView>(null);
  const [point, setPoint] = useState<LatLng | null>(
    editing ? { latitude: editing.latitude, longitude: editing.longitude } : null,
  );
  const [radius, setRadius] = useState(editing?.radius ?? 200);
  const [name, setName] = useState(editing?.name ?? '');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  // Düzenlemiyorsak haritayı kullanıcının konumuna getir.
  useEffect(() => {
    if (editing) return;
    (async () => {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) return;
      const pos =
        (await Location.getLastKnownPositionAsync()) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      mapRef.current?.animateToRegion(
        { ...pos.coords, latitudeDelta: 0.03, longitudeDelta: 0.03 },
        500,
      );
    })().catch(() => {});
  }, [editing]);

  const choosePoint = (coord: LatLng) => {
    setPoint(coord);
    if (!name) {
      Location.reverseGeocodeAsync(coord)
        .then(([addr]) => {
          if (!addr) return;
          const label = [addr.street ?? addr.name, addr.district].filter(Boolean).join(', ');
          if (label) setName((prev) => prev || label);
        })
        .catch(() => {});
    }
  };

  const onMapPress = (e: { nativeEvent: { coordinate: LatLng } }) =>
    choosePoint(e.nativeEvent.coordinate);

  const search = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const [res] = await Location.geocodeAsync(query.trim());
      if (!res) {
        Alert.alert('Bulunamadı', 'Bu adres için sonuç yok. Haritaya dokunarak da seçebilirsin.');
        return;
      }
      const coord = { latitude: res.latitude, longitude: res.longitude };
      setPoint(coord);
      if (!name) setName(query.trim());
      mapRef.current?.animateToRegion({ ...coord, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 500);
    } catch {
      Alert.alert('Arama başarısız', 'İnternet bağlantını kontrol edip tekrar dene.');
    } finally {
      setSearching(false);
    }
  };

  const save = async () => {
    if (!point) return;
    setSaving(true);
    try {
      const perm = await requestLocationPermissions();
      if (perm === 'no-foreground') {
        Alert.alert('Konum izni gerekli', 'Alarmın çalışması için konum iznini vermelisin.');
        return;
      }
      await requestNotificationPermission();

      const alarm: Alarm = {
        id: editing?.id ?? newId(),
        name: name.trim() || 'Hedef',
        latitude: point.latitude,
        longitude: point.longitude,
        radius: Math.round(radius),
        active: true,
        createdAt: editing?.createdAt ?? Date.now(),
      };
      await upsertAlarm(alarm);
      await syncTracking();

      if (perm === 'no-background') {
        Alert.alert(
          'Arka plan izni yok',
          Platform.OS === 'android'
            ? 'Alarm kaydedildi ama telefon kilitliyken çalışması için Ayarlar > Konum izni > "Her zaman izin ver" seçmelisin.'
            : 'Alarm kaydedildi ama telefon kilitliyken çalışması için Ayarlar > Konum > "Her Zaman" seçmelisin.',
        );
      }
      onDone();
    } catch (e) {
      Alert.alert('Kaydedilemedi', String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <MapView
        ref={mapRef}
        style={styles.flex}
        initialRegion={{
          ...(point ?? ISTANBUL),
          latitudeDelta: point ? 0.01 : 0.2,
          longitudeDelta: point ? 0.01 : 0.2,
        }}
        showsUserLocation
        showsMyLocationButton
        onPress={onMapPress}
        onLongPress={onMapPress}
      >
        {point && (
          <>
            <Marker
              coordinate={point}
              draggable
              onDragEnd={(e) => choosePoint(e.nativeEvent.coordinate)}
              pinColor="#2563EB"
            />
            <Circle
              center={point}
              radius={radius}
              strokeColor="rgba(37,99,235,0.9)"
              fillColor="rgba(37,99,235,0.18)"
              strokeWidth={2}
            />
          </>
        )}
      </MapView>

      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="Adres ara (ör. Kadıköy İskelesi)"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={search}
          returnKeyType="search"
        />
        {searching && <ActivityIndicator style={{ marginLeft: 8 }} />}
      </View>

      <View style={styles.panel}>
        {!point ? (
          <Text style={styles.hint}>Haritada uyanmak istediğin noktaya dokun.</Text>
        ) : (
          <>
            <TextInput
              style={styles.nameInput}
              placeholder="Alarm adı (ör. Ev)"
              value={name}
              onChangeText={setName}
            />
            <View style={styles.row}>
              <Text style={styles.label}>Yarıçap</Text>
              <Text style={styles.radiusValue}>{formatDistance(radius)}</Text>
            </View>
            <Slider
              minimumValue={MIN_RADIUS}
              maximumValue={MAX_RADIUS}
              step={10}
              value={radius}
              onValueChange={setRadius}
              minimumTrackTintColor="#2563EB"
            />
            <View style={styles.presets}>
              {PRESETS.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setRadius(p)}
                  style={[styles.chip, Math.round(radius) === p && styles.chipActive]}
                >
                  <Text style={[styles.chipText, Math.round(radius) === p && styles.chipTextActive]}>
                    {formatDistance(p)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        <View style={styles.row}>
          <Pressable style={[styles.button, styles.secondary]} onPress={onCancel}>
            <Text style={styles.secondaryText}>Vazgeç</Text>
          </Pressable>
          <Pressable
            style={[styles.button, styles.primary, (!point || saving) && styles.disabled]}
            disabled={!point || saving}
            onPress={save}
          >
            <Text style={styles.primaryText}>{saving ? 'Kaydediliyor…' : 'Alarmı kur'}</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  searchBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 12,
    paddingHorizontal: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  searchInput: { flex: 1, height: 44, fontSize: 16 },
  panel: {
    backgroundColor: 'white',
    padding: 16,
    paddingBottom: 28,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    gap: 10,
  },
  hint: { fontSize: 16, color: '#475569', textAlign: 'center', paddingVertical: 8 },
  nameInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 16,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  label: { fontSize: 15, color: '#334155' },
  radiusValue: { fontSize: 18, fontWeight: '700', color: '#2563EB' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  chipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  chipText: { color: '#334155' },
  chipTextActive: { color: 'white', fontWeight: '600' },
  button: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#2563EB' },
  primaryText: { color: 'white', fontSize: 16, fontWeight: '700' },
  secondary: { backgroundColor: '#F1F5F9' },
  secondaryText: { color: '#334155', fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
