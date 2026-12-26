import { router } from 'expo-router';
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from '@workspace/i18n';

import { Colors } from '@/constants/colors';
import { KLogo } from '@/components/KLogo';
import { ensureSkiaReady } from '@/utils/loadSkia';
import { WELCOME_CONFIG } from '@/constants/welcomeConfig';
import { useAuth } from '@/contexts/AuthContext';
import { fetchProfileRouting } from '@/services/authService';

const ShadowCanvas = lazy(async () => {
  await ensureSkiaReady();
  return import('@/components/ShadowCanvas');
});

class SafeShadowCanvas extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: any) { console.warn('[Welcome] ShadowCanvas error:', error); }
  render() { return this.state.hasError ? null : this.props.children; }
}

function RevealWord({
  children,
  delay,
  style,
}: {
  children: string;
  delay: number;
  style?: any;
}) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(
      delay,
      withTiming(1, { duration: 620, easing: Easing.out(Easing.cubic) })
    );
  }, [delay, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 15 }],
  }));

  return (
    <Animated.Text style={[style, animatedStyle]}>
      {children}
    </Animated.Text>
  );
}

function RevealText({
  text,
  startDelay,
  style,
}: {
  text: string;
  startDelay: number;
  style?: any;
}) {
  const words = useMemo(() => text.trim().split(' ').filter(Boolean), [text]);
  return (
    <View style={styles.revealLine}>
      {words.map((word, index) => (
        <RevealWord
          key={`${word}-${index}`}
          delay={startDelay + index * 260}
          style={style}
        >
          {word}
        </RevealWord>
      ))}
    </View>
  );
}

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { t } = useTranslation();
  const { token, userId, isLoading: authLoading } = useAuth();
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(getCurrentLanguage());
  const [logoComplete, setLogoComplete] = useState(false);
  const animationTextOpacity = useSharedValue(0);

  const tagline = t('welcome.tagline');
  const taglineWordCount = tagline.trim().split(' ').filter(Boolean).length;
  const actionsRevealDelay = 1450 + Math.max(0, taglineWordCount - 1) * 260 + 620;
  const stageHeight = Math.min(205, Math.max(142, height * 0.22));
  const titleSize = Math.min(40, Math.max(32, width * 0.103));

  useEffect(() => {
    if (authLoading || !token || !userId) return;
    let active = true;
    fetchProfileRouting(userId)
      .then((routing) => {
        if (active) router.replace(routing.nextRoute as any);
      })
      .catch((error) => {
        console.warn('[Welcome] Could not resolve signed-in profile:', error);
      });
    return () => {
      active = false;
    };
  }, [authLoading, token, userId]);

  // Reveal the welcome copy only after the first complete KN animation,
  // matching the web welcome screen. The native canvas continues looping behind it.
  useEffect(() => {
    const timing = WELCOME_CONFIG.timing;
    const revealDelay =
      timing.darknessDuration +
      timing.enterDuration +
      timing.slowDuration +
      timing.convergeDuration +
      timing.scatterDuration +
      timing.gatherDuration +
      timing.textHoldDuration +
      timing.fadeOutDuration;
    const timer = setTimeout(() => setLogoComplete(true), revealDelay);
    return () => clearTimeout(timer);
  }, []);

  async function handleLanguageSelect(lang: SupportedLanguage) {
    await changeLanguage(lang);
    setCurrentLang(lang);
    try {
      await AsyncStorage.setItem('@kin_language', lang);
    } catch {
      // Language selection remains active for this session if storage is unavailable.
    }
  }

  return (
    <View style={[
      styles.root,
      {
        paddingTop: insets.top + 10,
        paddingBottom: Math.max(insets.bottom, 10) + 10,
        paddingHorizontal: width >= 600 ? 40 : 18,
      },
    ]}>
      <View pointerEvents="none" style={styles.warmGlowTop} />
      <View pointerEvents="none" style={styles.warmGlowBottom} />

      <View style={styles.header}>
        <View style={styles.brand}>
          <KLogo size={40} color={Colors.trust} />
          <Text style={styles.brandName}>KINN</Text>
        </View>

        <View style={styles.languagePicker}>
          {(['en', 'rw'] as SupportedLanguage[]).map((lang) => {
            const active = currentLang === lang;
            return (
              <Pressable
                key={lang}
                onPress={() => void handleLanguageSelect(lang)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={lang === 'rw' ? 'Hindura mu Kinyarwanda' : 'Switch to English'}
                style={[styles.languagePill, active && styles.languagePillActive]}
              >
                <Text style={[styles.languageText, active && styles.languageTextActive]}>
                  {lang.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.main}>
        <View style={[styles.animationStage, { height: stageHeight, maxWidth: 390 }]}>
          <SafeShadowCanvas>
            <Suspense fallback={null}>
              <ShadowCanvas
                textOpacity={animationTextOpacity}
                screenWidth={Math.min(width - 36, 390)}
                screenHeight={stageHeight}
              />
            </Suspense>
          </SafeShadowCanvas>
        </View>

        {logoComplete && (
          <View style={styles.copy}>
            <View style={styles.headline}>
              <View style={styles.headlineFirstLine}>
                <RevealText
                  text="Connection,"
                  startDelay={0}
                  style={[styles.headlineText, { fontSize: titleSize, lineHeight: titleSize * 1.05 }]}
                />
                <RevealText
                  text="with"
                  startDelay={520}
                  style={[styles.headlineText, styles.headlineGold, { fontSize: titleSize, lineHeight: titleSize * 1.05 }]}
                />
              </View>
              <RevealText
                text="intention."
                startDelay={850}
                style={[styles.headlineText, { fontSize: titleSize, lineHeight: titleSize * 1.05 }]}
              />
            </View>

            <View style={styles.taglineWrap}>
              <RevealText
                text={tagline}
                startDelay={1450}
                style={styles.tagline}
              />
            </View>

            <View style={styles.actions}>
              <ActionButtons
                actionsRevealDelay={actionsRevealDelay}
                createLabel={t('auth.email.createAccount')}
                signInLabel={t('welcome.signInAction')}
                onCreate={() => router.push('/(onboarding)/email')}
                onSignIn={() => router.push('/(onboarding)/sign-in')}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

function ActionButtons({
  actionsRevealDelay,
  createLabel,
  signInLabel,
  onCreate,
  onSignIn,
}: {
  actionsRevealDelay: number;
  createLabel: string;
  signInLabel: string;
  onCreate: () => void;
  onSignIn: () => void;
}) {
  const reveal = useSharedValue(0);
  useEffect(() => {
    reveal.value = withDelay(
      actionsRevealDelay,
      withTiming(1, { duration: 720, easing: Easing.out(Easing.cubic) })
    );
  }, [actionsRevealDelay, reveal]);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [{ translateY: (1 - reveal.value) * 16 }],
  }));

  return (
    <Animated.View style={[styles.actionsInner, animatedStyle]}>
      <Pressable
        style={({ pressed }) => [styles.createButton, pressed && styles.buttonPressed]}
        onPress={onCreate}
        accessibilityRole="button"
        accessibilityLabel={createLabel}
      >
        <Text style={styles.createButtonText}>{createLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onSignIn}
        style={({ pressed }) => [styles.signInButton, pressed && styles.buttonPressed]}
        accessibilityRole="button"
        accessibilityLabel={signInLabel}
      >
        <Text style={styles.signInButtonText}>{signInLabel}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: Colors.night,
  },
  warmGlowTop: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: 170,
    top: -190,
    left: -140,
    backgroundColor: 'rgba(255,198,41,0.055)',
  },
  warmGlowBottom: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    right: -170,
    bottom: -130,
    backgroundColor: 'rgba(217,157,0,0.045)',
  },
  header: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandName: {
    color: Colors.bone,
    fontFamily: 'Inter_700Bold',
    fontSize: 17,
    letterSpacing: 3,
  },
  languagePicker: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.045)',
    gap: 2,
  },
  languagePill: {
    minWidth: 42,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languagePillActive: {
    backgroundColor: Colors.trust,
  },
  languageText: {
    color: Colors.boneDim,
    fontFamily: 'Inter_700Bold',
    fontSize: 11,
    letterSpacing: 1,
  },
  languageTextActive: {
    color: Colors.night,
  },
  main: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 4,
  },
  animationStage: {
    width: '100%',
    alignSelf: 'center',
    overflow: 'visible',
  },
  copy: {
    width: '100%',
    alignItems: 'center',
    marginTop: 2,
  },
  headline: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headlineFirstLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    flexWrap: 'nowrap',
  },
  headlineText: {
    color: Colors.bone,
    fontFamily: 'Fraunces_700Bold',
    letterSpacing: -1.6,
    lineHeight: 42,
    includeFontPadding: false,
  },
  headlineGold: {
    color: Colors.trust,
    marginLeft: 8,
  },
  revealLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'baseline',
  },
  taglineWrap: {
    width: '100%',
    maxWidth: 430,
    marginTop: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  tagline: {
    color: Colors.boneDim,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    includeFontPadding: false,
    marginRight: 5,
  },
  actions: {
    width: '100%',
    marginTop: 20,
  },
  actionsInner: {
    width: '100%',
    gap: 12,
  },
  createButton: {
    minHeight: 62,
    width: '100%',
    borderRadius: 32,
    backgroundColor: Colors.trust,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    shadowColor: Colors.trust,
    shadowOpacity: 0.22,
    shadowRadius: 17,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  createButtonText: {
    color: Colors.night,
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
  },
  signInButton: {
    minHeight: 62,
    width: '100%',
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
    backgroundColor: 'rgba(255,255,255,0.035)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  signInButtonText: {
    color: Colors.trust,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
  },
  buttonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
});
