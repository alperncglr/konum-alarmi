import { useEffect } from 'react';
import { BackHandler, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { easeOut } from '../motion';
import { colors, fonts } from '../theme';
import type { Alarm } from '../types';
import { Button, Icon, Star, Title } from './ui';

/** ••• düğmesinin ekrandaki yeri. */
export type Anchor = { x: number; y: number; width: number; height: number };

const WIDTH = 228;
const ROW = 50;
const PADDING = 6;
const HEIGHT = ROW * 3 + PADDING * 2;
const GAP = 4;

const appear = {
  animationName: {
    from: { opacity: 0, transform: [{ scale: 0.92 }] },
    to: { opacity: 1, transform: [{ scale: 1 }] },
  },
  animationDuration: 180,
  animationTimingFunction: easeOut,
} as const;

type Props = {
  alarm: Alarm;
  anchor: Anchor;
  onClose: () => void;
  onStar: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

/** Biletin ••• düğmesinden açılan menü; kaydırmayla yapılanların görünür hâli. */
export default function TicketMenu({ alarm, anchor, onClose, onStar, onEdit, onDelete }: Props) {
  const reduced = useReducedMotion();
  const screen = useWindowDimensions();
  const below = anchor.y + anchor.height + GAP;
  const up = below + HEIGHT > screen.height - 110;
  const left = Math.max(16, anchor.x + anchor.width - WIDTH);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View style={styles.layer} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Menüyü kapat"
      />
      <Animated.View
        style={[
          styles.menu,
          {
            left,
            top: up ? anchor.y - GAP - HEIGHT : below,
            transformOrigin: up ? 'right bottom' : 'right top',
          },
          !reduced && appear,
        ]}
      >
        <Button onPress={onStar} faceStyle={styles.row}>
          <Star size={22} filled={!alarm.starred} />
          <Title style={styles.text}>{alarm.starred ? 'Yıldızı kaldır' : 'Yıldızla'}</Title>
        </Button>
        <Button onPress={onEdit} faceStyle={styles.row}>
          <Icon name="edit" />
          <Title style={styles.text}>Düzenle</Title>
        </Button>
        {alarm.starred ? (
          <View style={styles.row}>
            <Icon name="lock" color={colors.switchOff} />
            <Title style={styles.locked}>Silmek için önce yıldızını kaldır</Title>
          </View>
        ) : (
          <Button onPress={onDelete} faceStyle={styles.row}>
            <Icon name="trash" color={colors.stamp} />
            <Title style={[styles.text, { color: colors.stamp }]}>Sil</Title>
          </Button>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 3 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(10,14,26,0.35)' },
  menu: {
    position: 'absolute',
    width: WIDTH,
    padding: PADDING,
    borderRadius: 14,
    backgroundColor: colors.white,
    boxShadow: '0 12px 32px rgba(10,14,26,0.45)',
  },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  text: { fontSize: 17 },
  locked: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 18, color: '#4B5368' },
});
