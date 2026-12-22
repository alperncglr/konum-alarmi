import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { colors, fonts } from '../theme';
import { easeIn, easeOut, springy } from '../motion';
import { formatDistance } from '../geo';
import type { OpeningMotion } from '../opening';
import type { Alarm } from '../types';
import { Button, Mono, Perforation, Title, Toggle } from './ui';

export const TICKET_HEIGHT = 146;
export const TICKET_GAP = 12;
const STUB_WIDTH = 92;

/** Biletin o an oynattığı kısa hareket. */
export type TicketEffect = 'on' | 'off' | 'new' | 'shift';

const press = {
  '0%': { transform: [{ scale: 1 }, { rotate: '0deg' }] },
  '35%': { transform: [{ scale: 0.95 }, { rotate: '-1deg' }] },
  '100%': { transform: [{ scale: 1 }, { rotate: '0deg' }] },
};
const shake = {
  '0%': { transform: [{ translateX: 0 }] },
  '25%': { transform: [{ translateX: -7 }] },
  '50%': { transform: [{ translateX: 6 }] },
  '75%': { transform: [{ translateX: -3 }] },
  '100%': { transform: [{ translateX: 0 }] },
};
const drop = {
  '0%': { transform: [{ translateY: -190 }, { rotate: '7deg' }] },
  '55%': { transform: [{ translateY: 10 }, { rotate: '-1.5deg' }] },
  '78%': { transform: [{ translateY: -4 }, { rotate: '0deg' }] },
  '100%': { transform: [{ translateY: 0 }, { rotate: '0deg' }] },
};
const shift = {
  '0%': { transform: [{ translateY: -(TICKET_HEIGHT + TICKET_GAP) }] },
  '100%': { transform: [{ translateY: 0 }] },
};
const stamp = {
  '0%': { opacity: 0, transform: [{ scale: 2.6 }, { rotate: '-16deg' }] },
  '70%': { opacity: 1, transform: [{ scale: 0.88 }, { rotate: '0deg' }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
};

const BODY_EFFECTS = {
  on: { animationName: press, animationDuration: 450, animationTimingFunction: springy },
  off: { animationName: shake, animationDuration: 400, animationTimingFunction: 'ease' },
  new: { animationName: drop, animationDuration: 800, animationTimingFunction: easeOut },
  shift: { animationName: shift, animationDuration: 550, animationTimingFunction: springy },
} as const;

type Props = {
  alarm: Alarm;
  distance: number | null;
  /** Listedeki sırası; biletler sırayla kayar. */
  index: number;
  /** Harita ekranına geçilirken bilet soldan dışarı kayar. */
  away: boolean;
  /** Silinirken sağdan dışarı kayar. */
  removing: boolean;
  effect?: TicketEffect;
  /** Uygulama açılırken desteden listeye geliş hareketi. */
  entrance?: OpeningMotion['deal'][number];
  onPress: () => void;
  onLongPress: () => void;
  onToggle: (active: boolean) => void;
};

export default function Ticket(props: Props) {
  const { alarm, distance, index, away, removing, effect, entrance, onPress, onLongPress, onToggle } = props;
  const reduced = useReducedMotion();
  const cut = new Date(alarm.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  const out = away || removing;

  return (
    <Animated.View
      style={{
        // Destede ilk bilet en üstte durur.
        zIndex: entrance ? 10 - index : 0,
        opacity: out ? 0 : 1,
        transform: [
          { translateX: removing ? 440 : away ? -460 : 0 },
          { rotate: removing ? '8deg' : away ? '-9deg' : '0deg' },
        ],
        transitionProperty: ['transform', 'opacity'],
        transitionDuration: reduced ? 0 : 480,
        transitionDelay: reduced || removing || effect ? 0 : index * 60,
        transitionTimingFunction: out ? easeIn : easeOut,
      }}
    >
      <Animated.View style={effect && !reduced ? BODY_EFFECTS[effect] : entrance}>
        <Animated.View
          style={[
            styles.ticket,
            {
              backgroundColor: alarm.active ? colors.ticket : colors.ticketOff,
              transitionProperty: 'backgroundColor',
              transitionDuration: reduced ? 0 : 350,
            },
          ]}
        >
          <Button
            style={styles.flex}
            faceStyle={styles.info}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityLabel={`${alarm.name} biletini değiştir`}
            accessibilityHint="Silmek için basılı tut"
            accessibilityActions={[{ name: 'delete', label: 'Sil' }]}
            onAccessibilityAction={onLongPress}
          >
            <Mono>{cut}</Mono>
            <Title style={styles.name} numberOfLines={2}>
              {alarm.name}
            </Title>
            <View style={styles.facts}>
              <Mono>Uzaklık {distance === null ? '–' : formatDistance(distance)}</Mono>
              <Mono>Kala {formatDistance(alarm.radius)}</Mono>
            </View>
          </Button>
          <Perforation vertical length={TICKET_HEIGHT} />
          <View style={styles.stub}>
            <Toggle value={alarm.active} onChange={onToggle} label={`${alarm.name} takibi`} />
            <Animated.View
              style={
                effect && effect !== 'shift' && !reduced
                  ? {
                      animationName: stamp,
                      animationDuration: 400,
                      animationDelay: effect === 'new' ? 600 : 0,
                      animationFillMode: 'backwards',
                      animationTimingFunction: 'ease-in',
                    }
                  : undefined
              }
            >
              <Mono>{alarm.active ? 'Geçerli' : 'Kapalı'}</Mono>
            </Animated.View>
          </View>
          <View style={[styles.hole, { top: -11 }]} />
          <View style={[styles.hole, { bottom: -11 }]} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  ticket: { height: TICKET_HEIGHT, flexDirection: 'row', borderRadius: 14, overflow: 'hidden' },
  info: { flex: 1, paddingVertical: 14, paddingHorizontal: 16, justifyContent: 'space-between' },
  name: { fontFamily: fonts.bold, fontSize: 23, lineHeight: 27, letterSpacing: -0.3 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 },
  stub: { width: STUB_WIDTH - 2, alignItems: 'center', justifyContent: 'center', gap: 8 },
  hole: {
    position: 'absolute',
    right: STUB_WIDTH - 12,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.bg,
  },
});

/** Açılıştaki boş biletler de aynı kalıbı kullanır. */
export const ticketStyles = { ticket: styles.ticket, hole: styles.hole };
