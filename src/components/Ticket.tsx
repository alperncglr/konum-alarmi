import { useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { colors, fonts } from '../theme';
import { easeIn, easeInOut, easeOut, springy } from '../motion';
import { formatDistance } from '../geo';
import type { Entrance } from '../opening';
import type { Alarm } from '../types';
import SwipeToTear from './SwipeToTear';
import { Button, Mono, Perforation, Star, Title, Toggle } from './ui';

export const TICKET_HEIGHT = 146;
export const TICKET_GAP = 12;
/** Biletlerin ekran kenarına uzaklığı. */
export const TICKET_MARGIN = 16;
const STUB_WIDTH = 92;

/** Biletin o an oynattığı kısa hareket. */
export type TicketEffect = 'on' | 'off' | 'new' | 'shift' | 'rise' | 'star';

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
/** Üstündeki bilet silinince boşluğu doldurur. */
const rise = {
  '0%': { transform: [{ translateY: TICKET_HEIGHT + TICKET_GAP }] },
  '100%': { transform: [{ translateY: 0 }] },
};
const starStamp = {
  '0%': { opacity: 0, transform: [{ scale: 3.4 }, { rotate: '-40deg' }] },
  '65%': { opacity: 1, transform: [{ scale: 0.82 }, { rotate: '6deg' }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
};
const stamp = {
  '0%': { opacity: 0, transform: [{ scale: 2.6 }, { rotate: '-16deg' }] },
  '70%': { opacity: 1, transform: [{ scale: 0.88 }, { rotate: '0deg' }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
};

export const BODY_EFFECTS = {
  on: { animationName: press, animationDuration: 450, animationTimingFunction: springy },
  off: { animationName: shake, animationDuration: 400, animationTimingFunction: 'ease' },
  new: { animationName: drop, animationDuration: 800, animationTimingFunction: easeOut },
  shift: { animationName: shift, animationDuration: 550, animationTimingFunction: springy },
  rise: { animationName: rise, animationDuration: 500, animationTimingFunction: springy },
  star: undefined,
} as const;

/** Önce anahtar döner, sonra bilet yeni sırasına kayar. */
const MOVE_DELAY = 220;
const MOVE_DURATION = 480;
export const MOVE_MS = MOVE_DELAY + MOVE_DURATION + 50;

/** Bilet yeni yerine yerleşti bile; eski yerinden başlayıp oraya kayar. */
const moveBy = (rows: number) =>
  ({
    animationName: {
      from: { transform: [{ translateY: rows * (TICKET_HEIGHT + TICKET_GAP) }] },
      to: { transform: [{ translateY: 0 }] },
    },
    animationDelay: MOVE_DELAY,
    animationDuration: MOVE_DURATION,
    animationTimingFunction: easeInOut,
    animationFillMode: 'backwards',
  }) as const;

type Props = {
  alarm: Alarm;
  distance: number | null;
  /** Listedeki sırası; biletler sırayla kayar. */
  index: number;
  /** Harita ekranına geçilirken bilet soldan dışarı kayar. */
  away: boolean;
  effect?: TicketEffect;
  /** Sırası değiştiyse kaç sıra aşağıdan geldiği (yukarıdan geldiyse eksi). */
  move?: number;
  /** Uygulama açılırken yerinde zıplayarak gelir. */
  entrance?: Entrance;
  /** Sil ve Yıldızla düğmeleri açık mı? */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPress: () => void;
  onToggle: (active: boolean) => void;
  onStar: () => void;
  onDelete: () => void;
};

type FaceProps = Pick<Props, 'alarm' | 'distance' | 'effect' | 'onPress' | 'onToggle' | 'onDelete'> & {
  onLongPress: () => void;
};

function TicketFace({ alarm, distance, effect, onPress, onLongPress, onToggle, onDelete }: FaceProps) {
  const reduced = useReducedMotion();
  const cut = new Date(alarm.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  const stamped = effect === 'on' || effect === 'off' || effect === 'new';

  return (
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
        accessibilityLabel={`${alarm.name} biletini değiştir${alarm.starred ? ', yıldızlı' : ''}`}
        accessibilityHint="Silmek ya da yıldızlamak için sağa kaydır veya basılı tut"
        accessibilityActions={[{ name: 'delete', label: 'Sil' }]}
        onAccessibilityAction={onDelete}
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
            stamped && !reduced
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
      {alarm.starred && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.star,
            effect === 'star' &&
              !reduced && {
                animationName: starStamp,
                animationDuration: 380,
                animationTimingFunction: 'ease-in',
              },
          ]}
        >
          <Star size={30} filled />
        </Animated.View>
      )}
      <View style={[styles.hole, { top: -11 }]} />
      <View style={[styles.hole, { bottom: -11 }]} />
    </Animated.View>
  );
}

const nothing = () => {};

export default function Ticket(props: Props) {
  const {
    alarm,
    distance,
    index,
    away,
    effect,
    move,
    entrance,
    open,
    onOpenChange,
    onPress,
    onToggle,
    onStar,
    onDelete,
  } = props;
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const [active, setActive] = useState(false);
  const swiping = useRef(false);

  return (
    <Animated.View
      style={{
        // Açılıp kapatılan bilet diğerlerinin üstünden geçer.
        zIndex: active ? 5 : move && (effect === 'on' || effect === 'off') ? 4 : 0,
        opacity: away ? 0 : 1,
        transform: [{ translateX: away ? -460 : 0 }, { rotate: away ? '-9deg' : '0deg' }],
        transitionProperty: ['transform', 'opacity'],
        transitionDuration: reduced ? 0 : 480,
        transitionDelay: reduced || effect ? 0 : index * 60,
        transitionTimingFunction: away ? easeIn : easeOut,
      }}
    >
      <Animated.View style={move && !reduced ? moveBy(move) : undefined}>
        <Animated.View style={effect && !reduced ? BODY_EFFECTS[effect] : entrance}>
          <SwipeToTear
            width={width - TICKET_MARGIN * 2}
            height={TICKET_HEIGHT}
            name={alarm.name}
            starred={!!alarm.starred}
            open={open}
            onOpenChange={onOpenChange}
            onStar={onStar}
            onDelete={onDelete}
            onActiveChange={setActive}
            swiping={swiping}
            copy={
              <TicketFace
                alarm={alarm}
                distance={distance}
                onPress={nothing}
                onLongPress={nothing}
                onToggle={nothing}
                onDelete={nothing}
              />
            }
          >
            <TicketFace
              alarm={alarm}
              distance={distance}
              effect={effect}
              onPress={() => !swiping.current && onPress()}
              onLongPress={() => !swiping.current && onOpenChange(true)}
              onToggle={(on) => !swiping.current && onToggle(on)}
              onDelete={onDelete}
            />
          </SwipeToTear>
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
  star: { position: 'absolute', right: STUB_WIDTH + 10, top: 10 },
  hole: {
    position: 'absolute',
    right: STUB_WIDTH - 12,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.bg,
  },
});
