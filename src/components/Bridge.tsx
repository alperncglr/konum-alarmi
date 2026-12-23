import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';

/** Boğaz köprüsü ve gün batımı; sol kenarı bilete karışır. Oran 2:1. */
const HANGERS = Array.from({ length: 11 }, (_, i) => {
  const x = 78 + i * 7.4;
  const t = (x - 115) / 45;
  return `M${x.toFixed(1)} ${(68 - 38 * t * t).toFixed(1)}V72`;
}).join('');
const SKYLINE =
  'M20 78V66h10v-6h8v6h7v-10h9v5h6v-9h5v-6l3-6 3 6v10h8v7h9v-9h10v5h8v-11h7v6h9v9h8v-7h10v-8h8v11h9v-5h11v9h10v-7h12v13z';

export default function Bridge({ width }: { width: number }) {
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 200 100" pointerEvents="none">
      <Defs>
        <LinearGradient id="bridge-fade" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={colors.ticket} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.ticket} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Circle cx={118} cy={50} r={29} fill={colors.sun} />
      <Path d={SKYLINE} fill={colors.city} />
      <G stroke={colors.ink} fill="none" strokeLinecap="round">
        <Path d={HANGERS} strokeWidth={1} />
        <Path d="M10 74Q52 70 70 30Q115 106 160 30Q176 66 206 72" strokeWidth={2.2} />
        <Path
          d="M67 88V28M73 88V28M157 88V28M163 88V28M67 44h6M67 58h6M157 44h6M157 58h6"
          strokeWidth={2.4}
        />
      </G>
      <Rect x={0} y={72} width={200} height={6} fill={colors.ink} />
      <Path
        d="M30 88h26M84 91h44M142 87h8M172 90h28"
        stroke={colors.ink}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Rect x={0} y={0} width={64} height={100} fill="url(#bridge-fade)" />
    </Svg>
  );
}
