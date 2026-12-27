import { useEffect, useRef } from 'react';
import { Animated, View, type DimensionValue } from 'react-native';
import { colors } from '../lib/theme';
import { useReduceMotion } from '../lib/reduceMotion';

/** One grey block that pulses while content loads (no motion when the phone asks for less). */
export function SkeletonBlock({ w, h, r = 8, style }: { w: DimensionValue; h: number; r?: number; style?: object }) {
  const pulse = useRef(new Animated.Value(0.5)).current;
  const still = useReduceMotion();
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, still]);
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: colors.greyTint, opacity: pulse }, style]} />;
}

/** Placeholder for a feed post while Home loads. */
export function SkeletonPost() {
  return (
    <View style={{ backgroundColor: '#FFFFFF', padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <SkeletonBlock w={48} h={48} r={24} />
        <View style={{ gap: 8 }}>
          <SkeletonBlock w={160} h={14} />
          <SkeletonBlock w={80} h={12} />
        </View>
      </View>
      <SkeletonBlock w="100%" h={200} r={16} />
      <SkeletonBlock w="80%" h={14} />
    </View>
  );
}

/** Placeholder for the Market grid while items load: two columns of cards. */
export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, paddingTop: 8 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ width: '47%', backgroundColor: '#FFFFFF', borderRadius: 18, overflow: 'hidden' }}>
          <SkeletonBlock w="100%" h={150} r={0} />
          <View style={{ padding: 12, gap: 8 }}>
            <SkeletonBlock w={90} h={18} />
            <SkeletonBlock w="80%" h={12} />
          </View>
        </View>
      ))}
    </View>
  );
}
