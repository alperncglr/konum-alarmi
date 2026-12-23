import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import Animated, {
  cubicBezier,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { colors, fonts } from '../theme';
import { easeOut, springy } from '../motion';
import { formatDistance } from '../geo';
import type { Entrance } from '../opening';
import { STORE_BUILD } from '../settings';
import type { Alarm } from '../types';
import Bridge from './Bridge';
import Journey from './Journey';
import SwipeToTear from './SwipeToTear';
import type { Anchor } from './TicketMenu';
import { TourSpot } from './Tour';
import { Button, Icon, Mono, Perforation, Star, Title, Toggle } from './ui';

const CLOSED_HEIGHT = 146;
/** Geçerli bilet yolculuğu gösterdiği için daha uzun. */
const ACTIVE_HEIGHT = 236;
const FOOT = 62;
const TICKET_GAP = 12;
/** Biletlerin ekran kenarına uzaklığı. */
export const TICKET_MARGIN = 16;
const STUB_WIDTH = 92;
const PADDING = 16;

/** Biletin o an oynattığı kısa hareket. */
export type TicketEffect = 'on' | 'off' | 'new' | 'star';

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
const starStamp = {
  '0%': { opacity: 0, transform: [{ scale: 3.4 }, { rotate: '-40deg' }] },
  '65%': { opacity: 1, transform: [{ scale: 0.82 }, { rotate: '6deg' }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
};

const BODY_EFFECTS = {
  on: { animationName: press, animationDuration: 450, animationTimingFunction: springy },
  off: { animationName: shake, animationDuration: 400, animationTimingFunction: 'ease' },
  new: { animationName: drop, animationDuration: 800, animationTimingFunction: easeOut },
  star: undefined,
} as const;

const ticketHeight = (active: boolean) => (active ? ACTIVE_HEIGHT : CLOSED_HEIGHT);

/** Her biletin listedeki yeri; sonuncusu listenin bittiği yer. */
export function rowTops(alarms: Alarm[]): number[] {
  const tops = [0];
  for (const a of alarms) tops.push(tops[tops.length - 1] + ticketHeight(a.active) + TICKET_GAP);
  return tops;
}
/** Sıralama değişince önce anahtar döner, sonra bilet yeni yerine kayar. */
const SORT_DELAY = 220;
const SORT_DURATION = 480;
const SORT_CURVE = [0.45, 0, 0.15, 1] as const;
/** Bilet boyunu değiştirmeden önce eski içerik silinir, değişince yenisi belirir. */
const FADE_OUT = 160;
const FADE_IN = 220;
const FADE_IN_DELAY = SORT_DELAY + 300;
export const SORT_MS = SORT_DELAY + SORT_DURATION + 50;

/**
 * Listede `top` yüksekliği, değişince oraya kayarak gider. Yer yalnızca bu değerle verilir: yerleşim bir anda
 * değişip sonra animasyonla geri alınsaydı telefonda bir kare yanlış yerde görünürdü.
 */
export function useRowPosition(top: number, sorting: boolean, instant = false) {
  const reduced = useReducedMotion();
  const y = useSharedValue(top);
  useEffect(() => {
    if (reduced || instant) y.value = top;
    else if (sorting)
      y.value = withDelay(
        SORT_DELAY,
        withTiming(top, { duration: SORT_DURATION, easing: Easing.bezier(...SORT_CURVE) }),
      );
    else y.value = withTiming(top, { duration: 520, easing: Easing.bezier(0.34, 1.56, 0.64, 1) });
    // Yalnızca yer değişince oynar; `sorting` o anki değişikliğin türünü söyler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top]);
  return y;
}

type Props = {
  alarm: Alarm;
  distance: number | null;
  /** Yola çıkıldığındaki uzaklık. */
  start: number | null;
  /** Listedeki yeri. */
  top: number;
  /** Yolculuk denemesi sürüyor mu? */
  preview: boolean;
  onPreview: () => void;
  onPreviewEnd: () => void;
  effect?: TicketEffect;
  /** Tanıtım turu bu bileti gösterir. */
  inTour: boolean;
  /** Son değişiklik sıralama mıydı, yoksa bilet mi eklendi / silindi. */
  sorting: boolean;
  /** Uygulama açılırken yerinde zıplayarak gelir. */
  entrance?: Entrance;
  /** Sil ve Yıldızla düğmeleri açık mı? */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** ••• düğmesine basıldı. */
  onMenu: (anchor: Anchor) => void;
  /** Menüden silindi, bilet yırtılıyor. */
  tearing: boolean;
  onPress: () => void;
  onToggle: (active: boolean) => void;
  onStar: () => void;
  onDelete: () => void;
  /** Yıldızlı bilet silinmeye çalışıldı. */
  onLocked: () => void;
};

/** Ad, bilet açıkken de kapalıyken de aynı tek satırda durur; uzunsa yazısı küçülür. */
const nameSize = (name: string) => Math.max(16, Math.min(23, (23 * 18) / name.length));

type FaceProps = Pick<
  Props,
  | 'alarm'
  | 'distance'
  | 'start'
  | 'effect'
  | 'preview'
  | 'onPreview'
  | 'onPreviewEnd'
  | 'onPress'
  | 'onToggle'
  | 'onDelete'
  | 'onMenu'
> & { width: number; inTour?: boolean; onLongPress: () => void };

function MoreButton({ name, onMenu, light }: { name: string; onMenu: Props['onMenu']; light?: boolean }) {
  const box = useRef<ViewInstance>(null);
  return (
    <View ref={box} collapsable={false}>
      <Button
        faceStyle={[styles.more, light && styles.moreLight]}
        accessibilityLabel={`${name} menüsü`}
        onPress={() => box.current?.measureInWindow((x, y, width, height) => onMenu({ x, y, width, height }))}
      >
        <Icon name="more" size={24} weight={4.4} />
      </Button>
    </View>
  );
}

function TicketFace(props: FaceProps) {
  const { alarm, distance, start, effect, width, preview } = props;
  const { active } = alarm;
  const reduced = useReducedMotion();
  const cut = new Date(alarm.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  // Tarih, ad, yıldız ve anahtar iki hâlde de aynı yerde. Kalanı önce silinir, bilet boyunu değiştirir,
  // sonra yeni hâli belirir; böylece iki hâl hiç üst üste binmez.
  const layer = (shown: boolean) =>
    ({
      opacity: shown ? 1 : 0,
      transitionProperty: 'opacity',
      transitionDuration: reduced ? 0 : shown ? FADE_IN : FADE_OUT,
      transitionDelay: reduced || !shown ? 0 : FADE_IN_DELAY,
    }) as const;
  const hidden = (shown: boolean) =>
    ({
      accessibilityElementsHidden: !shown,
      importantForAccessibility: shown ? 'auto' : 'no-hide-descendants',
    }) as const;

  return (
    <Animated.View
      style={[
        styles.ticket,
        {
          height: ticketHeight(active),
          backgroundColor: active ? colors.ticket : colors.ticketOff,
          transitionProperty: ['backgroundColor', 'height'],
          transitionDuration: reduced ? 0 : [350, SORT_DURATION],
          transitionDelay: reduced ? 0 : [0, SORT_DELAY],
          transitionTimingFunction: ['ease', cubicBezier(...SORT_CURVE)],
        },
      ]}
    >
      <Animated.View style={[styles.bridge, layer(active)]} pointerEvents="none">
        <Bridge width={184} />
      </Animated.View>
      <Button
        style={[styles.press, active ? { right: 0, bottom: FOOT } : { right: STUB_WIDTH, bottom: 0 }]}
        faceStyle={styles.info}
        onPress={props.onPress}
        onLongPress={props.onLongPress}
        accessibilityLabel={`${alarm.name} biletini değiştir${alarm.starred ? ', yıldızlı' : ''}${
          distance === null ? '' : `, ${formatDistance(distance)} uzakta`
        }`}
        accessibilityHint="Silmek ya da yıldızlamak için sağa kaydır veya basılı tut"
        accessibilityActions={[{ name: 'delete', label: 'Sil' }]}
        onAccessibilityAction={props.onDelete}
      >
        <Mono>{cut}</Mono>
        <Title
          style={[styles.name, { width: width - STUB_WIDTH - PADDING * 2, fontSize: nameSize(alarm.name) }]}
          numberOfLines={1}
        >
          {alarm.name}
        </Title>
        <>
          <Animated.View style={[styles.facts, layer(!active)]}>
            <Mono>Uzaklık {distance === null ? '–' : formatDistance(distance)}</Mono>
            <Mono>Kala {formatDistance(alarm.radius)}</Mono>
          </Animated.View>
          <Animated.View style={[styles.journey, { width: width - PADDING * 2 }, layer(active)]}>
            <Journey
              width={width - PADDING * 2}
              distance={distance}
              start={start}
              radius={alarm.radius}
              active={active}
              preview={preview && active}
              onPreviewEnd={props.onPreviewEnd}
            />
          </Animated.View>
        </>
      </Button>

      <Animated.View style={[styles.side, layer(!active)]} pointerEvents="none" {...hidden(!active)}>
        <Perforation vertical length={CLOSED_HEIGHT} />
        <View style={styles.state}>
          <Mono>Kapalı</Mono>
        </View>
        <View style={[styles.hole, { left: -10, top: -11 }]} />
        <View style={[styles.hole, { left: -10, top: CLOSED_HEIGHT - 11 }]} />
      </Animated.View>
      <Animated.View
        style={[styles.closedMore, layer(!active)]}
        pointerEvents={active ? 'none' : 'box-none'}
        {...hidden(!active)}
      >
        <MoreButton name={alarm.name} onMenu={props.onMenu} />
      </Animated.View>

      <Animated.View
        style={[styles.foot, layer(active)]}
        pointerEvents={active ? 'box-none' : 'none'}
        {...hidden(active)}
      >
        <View style={styles.footLine} pointerEvents="none">
          <Perforation length={width} />
        </View>
        <Icon name="bell" size={18} />
        <Title style={styles.footText} numberOfLines={1}>
          {formatDistance(alarm.radius)} kala
        </Title>
        {!STORE_BUILD && (
          <Button
            onPress={props.onPreview}
            faceStyle={styles.previewButton}
            hitSlop={6}
            accessibilityLabel={preview ? 'Denemeyi durdur' : `${alarm.name} yolculuğunu dene`}
          >
            <Icon name={preview ? 'stop' : 'play'} size={16} color={colors.white} fill={colors.white} />
            <Title style={styles.previewText}>
              {preview ? 'Durdur' : width < 356 ? 'Dene' : 'Yolculuğu dene'}
            </Title>
          </Button>
        )}
        <MoreButton name={alarm.name} onMenu={props.onMenu} light />
        <View style={[styles.hole, { left: -11, top: -11 }]} pointerEvents="none" />
        <View style={[styles.hole, { right: -11, top: -11 }]} pointerEvents="none" />
      </Animated.View>

      <Animated.View
        style={[
          styles.toggle,
          {
            top: active ? 10 : 45,
            transitionProperty: 'top',
            transitionDuration: reduced ? 0 : SORT_DURATION,
            transitionDelay: reduced ? 0 : SORT_DELAY,
            transitionTimingFunction: cubicBezier(...SORT_CURVE),
          },
        ]}
      >
        <Toggle value={active} onChange={props.onToggle} label={`${alarm.name} takibi`} />
        {props.inTour && <TourSpot step="toggle" />}
      </Animated.View>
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
    </Animated.View>
  );
}

const nothing = () => {};

export default function Ticket(props: Props) {
  const {
    alarm,
    distance,
    start,
    top,
    preview,
    onPreview,
    onPreviewEnd,
    effect,
    inTour,
    sorting,
    entrance,
    open,
    onOpenChange,
    onMenu,
    tearing,
    onPress,
    onToggle,
    onStar,
    onDelete,
    onLocked,
  } = props;
  const reduced = useReducedMotion();
  const width = useWindowDimensions().width - TICKET_MARGIN * 2;
  const [active, setActive] = useState(false);
  const swiping = useRef(false);
  const y = useRowPosition(top, sorting);
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <Animated.View
      // Açılıp kapatılan ya da yıldızlanan bilet diğerlerinin üstünden geçer.
      style={[styles.place, { zIndex: active ? 5 : effect && effect !== 'new' ? 4 : 0 }, place]}
    >
      {(effect === 'on' || effect === 'off') && <View style={styles.edge} pointerEvents="none" />}
      <Animated.View style={effect && !reduced ? BODY_EFFECTS[effect] : entrance}>
        <SwipeToTear
          width={width}
          height={ticketHeight(alarm.active)}
          name={alarm.name}
          starred={!!alarm.starred}
          open={open}
          onOpenChange={onOpenChange}
          tearing={tearing}
          onStar={onStar}
          onDelete={onDelete}
          onLocked={onLocked}
          onActiveChange={setActive}
          swiping={swiping}
          copy={
            <TicketFace
              alarm={alarm}
              distance={distance}
              start={start}
              width={width}
              preview={false}
              onPreview={nothing}
              onPreviewEnd={nothing}
              onPress={nothing}
              onLongPress={nothing}
              onToggle={nothing}
              onDelete={nothing}
              onMenu={nothing}
            />
          }
        >
          <TicketFace
            alarm={alarm}
            distance={distance}
            start={start}
            width={width}
            preview={preview}
            onPreview={() => !swiping.current && onPreview()}
            onPreviewEnd={onPreviewEnd}
            effect={effect}
            inTour={inTour}
            onPress={() => !swiping.current && onPress()}
            onLongPress={() => !swiping.current && onOpenChange(true)}
            onToggle={(on) => !swiping.current && onToggle(on)}
            onDelete={alarm.starred ? onLocked : onDelete}
            onMenu={(anchor) => !swiping.current && onMenu(anchor)}
          />
        </SwipeToTear>
        {inTour && (
          <>
            <TourSpot step="ticket" />
            <TourSpot step="swipe" />
          </>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, top: 0 },
  /** Aynı renkteki bir biletin üstünden geçerken kenarı belli olsun. */
  edge: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    left: -4,
    right: -4,
    borderRadius: 18,
    backgroundColor: colors.bg,
  },
  ticket: { borderRadius: 14, overflow: 'hidden' },
  press: { position: 'absolute', left: 0, top: 0 },
  info: { height: '100%', paddingVertical: 14, paddingHorizontal: PADDING },
  name: { fontFamily: fonts.bold, lineHeight: 27, letterSpacing: -0.3, marginTop: 11 },
  // Her parçanın yeri biletin üstüne göre sabit: bilet kısalırken içindekiler kaymaz.
  facts: {
    position: 'absolute',
    left: PADDING,
    top: CLOSED_HEIGHT - 32,
    flexDirection: 'row',
    columnGap: 14,
  },
  journey: { position: 'absolute', left: PADDING, top: 73, height: ACTIVE_HEIGHT - FOOT - 73 - 10 },
  bridge: { position: 'absolute', right: 0, top: 50 },
  side: { position: 'absolute', right: 0, top: 0, width: STUB_WIDTH, height: CLOSED_HEIGHT },
  state: { position: 'absolute', left: 2, right: 0, top: 85, alignItems: 'center' },
  toggle: { position: 'absolute', right: 19 },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ACTIVE_HEIGHT - FOOT,
    height: FOOT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: PADDING,
    paddingRight: 10,
  },
  footLine: { position: 'absolute', left: 0, top: -1 },
  footText: { flex: 1, fontSize: 16 },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  moreLight: { backgroundColor: colors.ticketLight },
  /** Adın altında, uzaklık yazısının üstünde: dar ekranda da ikisine binmez. */
  closedMore: { position: 'absolute', right: STUB_WIDTH + 3, top: 66 },
  previewButton: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 11,
    backgroundColor: colors.ink,
  },
  previewText: { fontSize: 15, color: colors.white },
  star: { position: 'absolute', right: STUB_WIDTH + 10, top: 10 },
  hole: { position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg },
});
