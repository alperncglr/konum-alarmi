import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { dismissAlarm, startAlarmSound } from '../alarm';
import type { RingingState } from '../types';

type Props = { ringing: RingingState; onDismissed: () => void };

export default function RingingScreen({ ringing, onDismissed }: Props) {
  useKeepAwake();

  // Uygulama bildirimden açıldıysa ses henüz çalmıyor olabilir: burada (yeniden) başlat.
  useEffect(() => {
    startAlarmSound();
  }, []);

  const stop = async () => {
    await dismissAlarm();
    onDismissed();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.emoji}>⏰</Text>
      <Text style={styles.title}>Uyan!</Text>
      <Text style={styles.body}>{ringing.alarmName} yakınındasın.</Text>
      <Pressable style={styles.button} onPress={stop}>
        <Text style={styles.buttonText}>Alarmı durdur</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  emoji: { fontSize: 96 },
  title: { fontSize: 56, fontWeight: '900', color: 'white' },
  body: { fontSize: 22, color: 'white', textAlign: 'center' },
  button: {
    marginTop: 40,
    backgroundColor: 'white',
    paddingVertical: 22,
    paddingHorizontal: 48,
    borderRadius: 999,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  buttonText: { fontSize: 22, fontWeight: '800', color: '#DC2626' },
});
