import type { Ref } from 'react';
import type { useLiveCircle } from './LiveCircle';

export type LatLng = { latitude: number; longitude: number };

export type TicketMapHandle = {
  /** `delta`: ekrana sığacak alan, derece olarak. */
  moveTo: (center: LatLng, delta: number) => void;
  /** Yerin haritadaki noktası (dp). */
  pointFor: (coord: LatLng) => Promise<{ x: number; y: number }>;
};

export type TicketMapProps = {
  ref: Ref<TicketMapHandle>;
  initial: { center: LatLng; delta: number };
  onReady: () => void;
  onCenter: (center: LatLng) => void;
  onPress: (coord: LatLng) => void;
  point: LatLng | null;
  onPinMoved: (coord: LatLng) => void;
  /** Değişince pin yeniden konur. */
  pinKey: number;
  /** Pinin hareketi sürüyor. */
  pinMoving: boolean;
  pinDelay: number;
  radius: number;
  live: ReturnType<typeof useLiveCircle>;
  reduced: boolean;
};
