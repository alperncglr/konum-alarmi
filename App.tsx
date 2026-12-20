import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import AlarmListScreen from './src/screens/AlarmListScreen';
import MapScreen from './src/screens/MapScreen';
import RingingScreen from './src/screens/RingingScreen';
import { setupNotifications } from './src/alarm';
import { getRinging } from './src/storage';
import { syncTracking } from './src/tracking';
import type { Alarm, RingingState } from './src/types';

type Screen = { name: 'list' } | { name: 'map'; editing: Alarm | null };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const [ringing, setRingingState] = useState<RingingState | null>(null);

  const checkRinging = useCallback(async () => setRingingState(await getRinging()), []);

  useEffect(() => {
    setupNotifications().catch(() => {});
    syncTracking().catch(() => {});
    checkRinging();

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

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.root, ringing && styles.ringingBg]}
        edges={screen.name === 'map' && !ringing ? ['top'] : ['top', 'bottom']}
      >
        <StatusBar style={ringing ? 'light' : 'dark'} />
        {ringing ? (
          <RingingScreen ringing={ringing} onDismissed={() => setRingingState(null)} />
        ) : screen.name === 'map' ? (
          <MapScreen
            editing={screen.editing}
            onDone={() => setScreen({ name: 'list' })}
            onCancel={() => setScreen({ name: 'list' })}
          />
        ) : (
          <AlarmListScreen
            onNew={() => setScreen({ name: 'map', editing: null })}
            onEdit={(alarm) => setScreen({ name: 'map', editing: alarm })}
            onTestRing={checkRinging}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  ringingBg: { backgroundColor: '#DC2626' },
});
