import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { BricolageGrotesque_500Medium } from '@expo-google-fonts/bricolage-grotesque/500Medium';
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { DMMono_400Regular } from '@expo-google-fonts/dm-mono/400Regular';
import AlarmListScreen, { type ListEvent } from './src/screens/AlarmListScreen';
import MapScreen from './src/screens/MapScreen';
import RingingScreen from './src/screens/RingingScreen';
import DemoWatcher from './src/DemoWatcher';
import Tour from './src/components/Tour';
import { onMap, tourSteps, type TourStep } from './src/tour';
import { setupNotifications } from './src/alarm';
import { getRinging, loadAlarms } from './src/storage';
import { getSettings, saveSettings, type Settings } from './src/settings';
import { syncTracking } from './src/tracking';
import { colors } from './src/theme';
import type { Alarm, RingingState } from './src/types';

/**
 * Liste hep altta durur; harita ve alarm ekranı üstüne gelir. Böylece ekranlar geçiş sırasında
 * aynı anda görünebilir.
 */
export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_500Medium,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    DMMono_400Regular,
  });
  const [map, setMap] = useState<{ editing: Alarm | null; forTour?: boolean } | null>(null);
  const [tour, setTour] = useState<{ steps: TourStep[]; activeTicket: boolean } | null>(null);
  const [tourStep, setTourStep] = useState<TourStep | null>(null);
  const [listAway, setListAway] = useState(false);
  const [event, setEvent] = useState<ListEvent | null>(null);
  const [ringing, setRingingState] = useState<RingingState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [hasActive, setHasActive] = useState(false);
  const [ringChecked, setRingChecked] = useState(false);
  /** Alarm çalarken açıldıysa ya da çalmaya başladıysa açılış hareketi oynamaz. */
  const [opening, setOpening] = useState(true);
  /** Durdurulan alarm: kapanış hareketi sürerken gelen eski kayıt ekranı yeniden açmasın. */
  const dismissedAt = useRef(0);

  const checkRinging = useCallback(async () => {
    const next = await getRinging();
    if (next && next.startedAt !== dismissedAt.current) {
      setOpening(false);
      setRingingState((prev) => (prev?.startedAt === next.startedAt ? prev : next));
    }
    setHasActive((await loadAlarms()).some((a) => a.active));
  }, []);

  useEffect(() => {
    getSettings().then(setSettings);
    setupNotifications().catch(() => {});
    syncTracking().catch(() => {});
    checkRinging().finally(() => setRingChecked(true));

    // Arka plan görevi alarmı tetiklediyse ekrana getir.
    const poll = setInterval(checkRinging, 1500);
    const appState = AppState.addEventListener('change', (s) => s === 'active' && checkRinging());
    const notif = Notifications.addNotificationResponseReceivedListener(() => checkRinging());
    return () => {
      clearInterval(poll);
      appState.remove();
      notif.remove();
    };
  }, [checkRinging]);

  useEffect(() => {
    if (ringing) Keyboard.dismiss();
  }, [ringing]);

  const changeSettings = async (next: Settings) => {
    setSettings(next);
    await saveSettings(next);
    await syncTracking().catch(() => {});
  };

  const slide = useSharedValue(1);
  const openMap = (editing: Alarm | null, forTour = false) => {
    if (map) return;
    setMap({ editing, forTour });
    setListAway(true);
  };

  const endTour = useCallback(() => {
    setTour(null);
    setTourStep(null);
  }, []);
  useEffect(() => {
    if (ringing) endTour();
  }, [ringing, endTour]);

  // Alarm çalıyorsa yazı tipini bekleme: durdurma tuşu her durumda hemen görünmeli.
  const ready = ringChecked && (fontsLoaded || fontError);
  if (!ready && !ringing) return <View style={styles.root} />;

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.root}>
        <StatusBar style="light" />
        {settings?.demoMode && hasActive && !ringing && <DemoWatcher onCheck={checkRinging} />}
        <View style={styles.list} pointerEvents="box-none">
          <AlarmListScreen
            settings={settings}
            onChangeSettings={changeSettings}
            away={listAway}
            slide={slide}
            event={event}
            opening={opening}
            onNew={() => openMap(null)}
            onEdit={(alarm) => openMap(alarm)}
            onTestRing={checkRinging}
            tour={tourStep}
            onTour={(first) => {
              if (!map) setTour({ steps: tourSteps(!!first), activeTicket: !!first?.active });
            }}
          />
        </View>
        {map && (
          <View style={styles.map} pointerEvents="box-none">
            <MapScreen
              editing={map.editing}
              tour={map.forTour ? tourStep : undefined}
              slide={slide}
              onSaved={(alarm) => {
                setListAway(false);
                setEvent({ id: alarm.id, type: map.editing ? 'edited' : 'created', at: Date.now() });
                checkRinging();
              }}
              onCancel={() => setListAway(false)}
              onClosed={() => setMap(null)}
            />
          </View>
        )}
        {tour && (
          <View style={styles.tour} pointerEvents="box-none">
            <Tour
              steps={tour.steps}
              activeTicket={tour.activeTicket}
              onStep={(step) => {
                setTourStep(step);
                if (onMap(step)) openMap(null, true);
              }}
              onEnd={endTour}
            />
          </View>
        )}
        {ringing && (
          <View style={styles.ringing} pointerEvents="box-none">
            <RingingScreen
              key={ringing.startedAt}
              ringing={ringing}
              onClosing={() => {
                dismissedAt.current = ringing.startedAt;
              }}
              onClosed={() => {
                setRingingState(null);
                setEvent({ id: ringing.alarmId, type: 'rang', at: Date.now() });
              }}
            />
          </View>
        )}
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  // Telefonda sırası verilmeyen katmanın içindeki zIndex'ler dışarı taşar ve liste, alarm ekranının
  // üstüne çıkıp "Alarmı durdur"u kapatır. Bu yüzden her ekranın sırası açıkça verilir.
  list: { ...StyleSheet.absoluteFill, zIndex: 0 },
  map: { ...StyleSheet.absoluteFill, zIndex: 1 },
  tour: { ...StyleSheet.absoluteFill, zIndex: 2 },
  ringing: { ...StyleSheet.absoluteFill, zIndex: 3 },
});
