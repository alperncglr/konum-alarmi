import { useState, type ReactNode } from 'react';
import {
  Pressable,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { springy } from '../motion';

/** Bilet yazıları sabit yükseklikte olduğu için büyütme sınırlı tutulur. */
const MAX_FONT_SCALE = 1.25;

export function Title({ style, ...props }: TextProps) {
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...props}
      style={[{ fontFamily: fonts.bold, color: colors.ink }, style]}
    />
  );
}

export function Mono({ style, ...props }: TextProps) {
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...props}
      style={[{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink }, style]}
    />
  );
}

type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  /** Dokunma alanının yerleşimi (flex vb.). */
  style?: StyleProp<ViewStyle>;
  /** Basınca içeri çöken yüzey. */
  faceStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** Basınca içeri çöken, bırakınca yaylanan tuş. */
export function Button({ style, faceStyle, children, disabled, ...props }: ButtonProps) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      {...props}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={style}
    >
      <Animated.View
        style={[
          faceStyle,
          {
            opacity: disabled ? 0.5 : 1,
            transform: [{ scale: pressed ? 0.93 : 1 }, { translateY: pressed ? 3 : 0 }],
            transitionProperty: 'transform',
            transitionDuration: reduced ? 0 : pressed ? 60 : 400,
            transitionTimingFunction: springy,
          },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

type ToggleProps = {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  offColor?: string;
  disabled?: boolean;
};

export function Toggle({ value, onChange, label, offColor = colors.switchOff, disabled }: ToggleProps) {
  const reduced = useReducedMotion();
  return (
    <Button
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!value)}
    >
      <Animated.View
        style={{
          width: 52,
          height: 32,
          padding: 3,
          borderRadius: 16,
          backgroundColor: value ? colors.ink : offColor,
          transitionProperty: 'backgroundColor',
          transitionDuration: reduced ? 0 : 300,
        }}
      >
        <Animated.View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            backgroundColor: colors.white,
            transform: [{ translateX: value ? 20 : 0 }],
            transitionProperty: 'transform',
            transitionDuration: reduced ? 0 : 350,
            transitionTimingFunction: springy,
          }}
        />
      </Animated.View>
    </Button>
  );
}

/** Kesik çizgi. iOS tek kenarda "dashed" çizemediği için SVG kullanılır. */
export function Perforation({ length, vertical }: { length: number; vertical?: boolean }) {
  return (
    <Svg width={vertical ? 2 : length} height={vertical ? length : 2} pointerEvents="none">
      <Line
        x1={vertical ? 1 : 0}
        y1={vertical ? 0 : 1}
        x2={vertical ? 1 : length}
        y2={vertical ? length : 1}
        stroke={colors.ink}
        strokeWidth={2}
        strokeDasharray="6 4"
      />
    </Svg>
  );
}

const ICONS = {
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
  plus: 'M12 5v14M5 12h14',
  bellOff: 'M6 17v-6a6 6 0 0 1 9-5.2M18 11v6l2 2H8M10 21h4M4 4l16 16',
  bus: 'M6 4h12a1.5 1.5 0 0 1 1.5 1.5V17h-15V5.5A1.5 1.5 0 0 1 6 4zM4.5 11.5h15M7.5 17v2.5M16.5 17v2.5M8 14.3h.01M16 14.3h.01',
  pin: 'M12 21.5S5 15 5 9.6a7 7 0 0 1 14 0C19 15 12 21.5 12 21.5z',
  play: 'M8 5.5v13l10.5-6.5z',
  stop: 'M7 7h10v10H7z',
  back: 'M15 5l-7 7 7 7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  info: 'M12 2.8a9.2 9.2 0 1 0 0 18.4a9.2 9.2 0 1 0 0-18.4zM12 11.2v5.3M12 7.5h.01',
  search: 'M16.5 16.5 21 21M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z',
} as const;

export function Icon({
  name,
  size = 22,
  color = colors.ink,
  fill = 'none',
  weight = 2.4,
}: {
  name: keyof typeof ICONS;
  size?: number;
  color?: string;
  fill?: string;
  weight?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path
        d={ICONS[name]}
        fill={fill}
        stroke={color}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Biletteki yıldız damgası; içi boş hâli düğmede kullanılır. */
export function Star({ size, filled }: { size: number; filled: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path
        d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"
        fill={filled ? colors.pin : 'none'}
        stroke={colors.ink}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export const PIN_WIDTH = 44;
export const PIN_HEIGHT = 56;

export function Pin({ scale = 1 }: { scale?: number }) {
  return (
    <View pointerEvents="none">
      <Svg width={PIN_WIDTH * scale} height={PIN_HEIGHT * scale} viewBox="0 0 44 56">
        <Path
          d="M22 54S3 36 3 21a19 19 0 0 1 38 0c0 15-19 33-19 33z"
          fill={colors.pin}
          stroke={colors.ink}
          strokeWidth={2.5}
        />
        <Circle cx={22} cy={21} r={6.5} fill={colors.white} stroke={colors.ink} strokeWidth={2.5} />
      </Svg>
    </View>
  );
}
