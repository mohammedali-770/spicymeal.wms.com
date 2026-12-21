import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet } from 'react-native';

// The opening: the app starts in the First Taste company look (same background and mark as the splash screen),
// then fades smoothly into the Spicy Meal ERP look of the screens underneath. Shown once each time the signed-in
// part of the app opens (cold start, after sign-in, after unlock).
const SPLASH_BG = '#F7F3ED'; // app.json expo-splash-screen backgroundColor, so the hand-over is seamless

export function BrandIntro() {
  const [done, setDone] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const word = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (!alive) return;
      const out = Animated.parallel([
        Animated.timing(fade, { toValue: 0, duration: reduce ? 250 : 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ...(reduce ? [] : [Animated.timing(scale, { toValue: 1.08, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true })]),
      ]);
      Animated.sequence([
        Animated.timing(word, { toValue: 1, duration: reduce ? 0 : 380, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.delay(reduce ? 300 : 420),
        out,
      ]).start(() => { if (alive) setDone(true); });
    });
    return () => { alive = false; };
  }, [fade, word, scale]);

  if (done) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.stage, { opacity: fade }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[s.center, { transform: [{ scale }] }]}>
        <Image source={require('../../assets/splash-icon.png')} style={s.mark} resizeMode="contain" />
        <Animated.View style={{ opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
          <Image source={require('../../assets/wordmark.png')} style={s.word} resizeMode="contain" />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  stage: { backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  center: { alignItems: 'center' },
  mark: { width: 200, height: 200 },
  word: { width: 170, height: 57, marginTop: 6 },
});
