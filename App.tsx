import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import AlarmListScreen from './src/screens/AlarmListScreen';
import MapScreen from './src/screens/MapScreen';
import RingingScreen from './src/screens/RingingScreen';
import DemoWatcher from './src/DemoWatcher';
import { setupNotifications } from './src/alarm';
import { getRinging, loadAlarms } from './src/storage';
import { getSettings, saveSettings, type Settings } from './src/settings';
import { syncTracking } from './src/tracking';
import type { Alarm, RingingState } from './src/types';

type Screen = { name: 'list' } | { name: 'map'; editing: Alarm | null };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const [ringing, setRingingState] = useState<RingingState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [hasActive, setHasActive] = useState(false);

  const checkRinging = useCallback(async () => {
    setRingingState(await getRinging());
    setHasActive((await loadAlarms()).some((a) => a.active));
  }, []);

  useEffect(() => {
    getSettings().then(setSettings);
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

  const changeSettings = async (next: Settings) => {
    setSettings(next);
    await saveSettings(next);
    await syncTracking().catch(() => {});
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.root, ringing && styles.ringingBg]}
        edges={screen.name === 'map' && !ringing ? ['top'] : ['top', 'bottom']}
      >
        <StatusBar style={ringing ? 'light' : 'dark'} />
        {settings?.demoMode && hasActive && !ringing && <DemoWatcher onCheck={checkRinging} />}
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
            settings={settings}
            onChangeSettings={changeSettings}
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
