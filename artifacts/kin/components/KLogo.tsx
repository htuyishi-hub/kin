import React, { useEffect } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';

type Props = {
  size?: number;
  color?: string;
  pulse?: boolean;
  variant?: 'full' | 'mark';
};

/**
 * Official KINN mark.
 * Geometry is redrawn from the approved welcome-screen logo:
 * three angular yellow pieces on a pure-black tile.
 * Keep this as the single reusable mark for app branding and support avatars.
 */
export function KLogo({
  size = 40,
  color = '#FFC629',
  pulse = false,
}: Props) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!pulse) return;
    scale.value = withSequence(
      withTiming(1.18, { duration: 280, easing: Easing.out(Easing.ease) }),
      withTiming(0.94, { duration: 160, easing: Easing.in(Easing.ease) }),
      withTiming(1.06, { duration: 200, easing: Easing.out(Easing.ease) }),
      withTiming(1.00, { duration: 300, easing: Easing.inOut(Easing.ease) }),
    );
    opacity.value = withSequence(
      withTiming(0.8, { duration: 280 }),
      withTiming(1.0, { duration: 460 }),
    );
  }, [pulse]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={animStyle}>
      <Svg width={size} height={size} viewBox="0 0 660 660" fill="none">
        <Rect x="0" y="0" width="660" height="660" rx="0" fill="#000000" />
        <Path
          d="M115 156 H213 V279 L115 368 Z"
          fill={color}
        />
        <Path
          d="M383 156 H512 L350 331 L286 261 Z"
          fill={color}
        />
        <Path
          d="M55 515 L256 297 L359 410 L465 294 H596 L396 515 L293 401 L185 515 Z"
          fill={color}
        />
      </Svg>
    </Animated.View>
  );
}

export const KinnLogo = KLogo;
