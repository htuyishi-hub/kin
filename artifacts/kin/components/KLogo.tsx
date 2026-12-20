import React, { useEffect } from 'react';
import Svg, { Path } from 'react-native-svg';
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
 * Official KINN mark, traced from the approved clean master artwork.
 * Transparent vector component: surrounding screens own their backgrounds.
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
      <Svg width={size} height={size * 628 / 1023} viewBox="0 0 1023 628">
        <Path d="M 998 241 L 774 241 L 580 423 L 578 423 L 397 249 L 170 462 L 24 603 L 244 603 L 441 419 L 443 419 L 627 602 L 803 429 Z" fill={color} />
        <Path d="M 863 25 L 626 25 L 444 201 L 545 295 L 559 306 Z" fill={color} />
        <Path d="M 325 24 L 150 25 L 150 390 L 325 222 Z" fill={color} />
      </Svg>
    </Animated.View>
  );
}

export const KinnLogo = KLogo;
