import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { easeIn, springy } from '../motion';
import { colors, fonts } from '../theme';
import type { OpeningMotion } from '../opening';
import { TICKET_HEIGHT, ticketStyles } from './Ticket';
import { Icon, Perforation, Title } from './ui';

const letterIn = {
  from: { opacity: 0, transform: [{ translateY: 50 }, { scale: 0.4 }, { rotate: '14deg' }] },
  to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '0deg' }] },
};
const nameOut = {
  from: { opacity: 1, transform: [{ translateY: 0 }] },
  to: { opacity: 0, transform: [{ translateY: -60 }] },
};

/** Destenin üstünde harf harf beliren uygulama adı. */
export function OpeningName({ width, height }: { width: number; height: number }) {
  return (
    <Animated.View
      style={[
        styles.name,
        {
          top: height * 0.2,
          animationName: nameOut,
          animationDuration: '0.25s',
          animationDelay: '1.2s',
          animationTimingFunction: easeIn,
          animationFillMode: 'both',
        },
      ]}
    >
      {[...'Konum Alarmı'].map((letter, i) => (
        <Animated.View
          key={i}
          style={{
            animationName: letterIn,
            animationDuration: '0.38s',
            animationDelay: `${0.4 + i * 0.04}s`,
            animationTimingFunction: springy,
            animationFillMode: 'both',
          }}
        >
          <Title style={[styles.letter, { fontSize: Math.min(54, width * 0.138) }]} allowFontScaling={false}>
            {letter === ' ' ? '\u00a0' : letter}
          </Title>
        </Animated.View>
      ))}
    </Animated.View>
  );
}

/** Hiç bilet yokken destede arkada duran boş biletler. */
export function BlankTickets({ motion }: { motion: OpeningMotion }) {
  return motion.folded.map((style, i) => (
    <Animated.View key={i} style={[ticketStyles.ticket, styles.blank, style]}>
      <View style={styles.perforation}>
        <Perforation vertical length={TICKET_HEIGHT} />
      </View>
      <View style={[ticketStyles.hole, { top: -11 }]} />
      <View style={[ticketStyles.hole, { bottom: -11 }]} />
    </Animated.View>
  ));
}

/** "Yeni bilet kes" düğmesine dönüşen boş bilet. Bittiğinde gerçek düğmeyle birebir aynıdır. */
export function MorphingTicket({ motion }: { motion: OpeningMotion }) {
  return (
    <Animated.View style={[styles.morph, motion.morph]}>
      <Animated.View style={[styles.perforation, motion.perforation]}>
        <Perforation vertical length={TICKET_HEIGHT} />
      </Animated.View>
      <Animated.View style={[ticketStyles.hole, { top: -11 }, motion.holeTop]} />
      <Animated.View style={[ticketStyles.hole, { bottom: -11 }, motion.holeBottom]} />
      <Animated.View style={motion.plus}>
        <Icon name="plus" />
      </Animated.View>
      <Animated.View style={motion.label}>
        <Title style={styles.label}>Yeni bilet kes</Title>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  name: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
  letter: { fontFamily: fonts.black, letterSpacing: -2, color: colors.white },
  blank: { position: 'absolute', left: 16, right: 16, top: 0, backgroundColor: colors.ticketOff },
  perforation: { position: 'absolute', right: 90, top: 0 },
  morph: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    borderRadius: 14,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: { fontSize: 19 },
});
