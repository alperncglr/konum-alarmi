/** "Bilet koçanı" görünümünün renkleri ve yazı tipleri. */
export const colors = {
  bg: '#2F3A56',
  slot: '#141A2A',
  ink: '#1C2233',
  ticket: '#FFD966',
  ticketLight: '#FFE9A6',
  ticketTrack: '#CDA92F',
  ticketOff: '#C5CBD8',
  switchOff: '#667089',
  switchOffOnBg: '#8791AB',
  pink: '#FFB3C7',
  pin: '#E8436E',
  pinFill: 'rgba(232,67,110,0.22)',
  alarm: '#D42A58',
  alarmRing: '#EB5A82',
  stamp: '#C21F4C',
  /** Köprü çizimi. */
  sun: '#F58455',
  city: '#CB8C33',
  muted: '#D3D9E8',
  white: '#FFFFFF',
} as const;

/** Adlar App.tsx'te yüklenen yazı tipleriyle aynı olmalı. */
export const fonts = {
  bold: 'BricolageGrotesque_700Bold',
  black: 'BricolageGrotesque_800ExtraBold',
  regular: 'BricolageGrotesque_500Medium',
  mono: 'DMMono_400Regular',
} as const;
