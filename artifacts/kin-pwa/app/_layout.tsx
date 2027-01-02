import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import {
  Fraunces_600SemiBold,
  Fraunces_700Bold,
} from "@expo-google-fonts/fraunces";
import { setBaseUrl, useGetMe } from "@workspace/api-client-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Localization from "expo-localization";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { initI18n, changeLanguage, type SupportedLanguage } from "@workspace/i18n";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : "https://kin-x81d.onrender.com");

setBaseUrl(apiBaseUrl);

SplashScreen.preventAutoHideAsync().catch(() => {});

let Notifications: any = null;
if (Platform.OS !== "web") {
  try {
    Notifications = require("expo-notifications");
    Notifications?.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch {
    // ignore
  }
}


const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error: any) => {
        const status = error?.status ?? error?.response?.status;
        // Don’t spam the API (and don’t crash UI) on auth failures.
        if (status === 401) return false;
        return failureCount < 1;
      },
      staleTime: 30_000,
      retryOnMount: true,
    },
  },
});



async function registerPushToken(token: string | null) {
  if (Platform.OS === "web" || !token || !Notifications) return;
  try {
    // Android requires a notification channel before the permission prompt.
    if (Platform.OS === "android") {
      // Use a new channel ID so Android devices that already created the old
      // channel receive the sound/vibration defaults instead of immutable old settings.
      await Notifications.setNotificationChannelAsync("kinn-alerts-v2", {
        name: "KINN alerts",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        enableVibrate: true,
        vibrationPattern: [0, 250, 150, 250],
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") return;

    // A Replit deployment ID is not an Expo/EAS project ID. Resolve the actual
    // EAS ID from build metadata or an explicit public build variable instead.
    const projectId =
      Constants.easConfig?.projectId ??
      Constants.expoConfig?.extra?.eas?.projectId ??
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
    if (!projectId) {
      console.warn("[push] Expo project ID is missing; this device cannot receive Expo push notifications yet.");
      return;
    }

    const pushToken = await Notifications.getExpoPushTokenAsync({ projectId });
    const response = await fetch(`${apiBaseUrl}/api/me/push-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ token: pushToken.data }),
    });
    if (!response.ok) {
      throw new Error(`Push token registration failed (${response.status}).`);
    }
  } catch (error) {
    console.warn("[push] Device registration did not complete.", error);
  }
}

function PushRegistrar() {
  const { token, isLoading } = useAuth();

  useEffect(() => {
    if (Platform.OS === "web" || !Notifications) return;
    if (!isLoading && token) registerPushToken(token);
    const tokenSubscription = Notifications.addPushTokenListener(() => {
      if (!isLoading && token) void registerPushToken(token);
    });
    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response: any) => {
      const data = response?.notification?.request?.content?.data ?? {};
      if (data.type === "incoming_call" && typeof data.matchId === "string") {
        router.push({ pathname: "/call/[matchId]", params: { matchId: data.matchId, callType: data.callType === "audio" ? "audio" : "video" } } as any);
      } else if (data.type === "golden_bid" || data.screen === "likes" || data.screen === "admirers") {
        router.push("/(tabs)/admirers" as any);
      } else if (data.screen === "matches") {
        router.push("/(tabs)/matches" as any);
      } else if (data.screen === "group_chat" && typeof data.groupMatchId === "string") {
        router.push({ pathname: "/group-dating", params: { matchId: data.groupMatchId } } as any);
      } else if (data.screen === "chat" && typeof data.matchId === "string") {
        router.push({ pathname: "/match/[matchId]", params: { matchId: data.matchId } } as any);
      } else if (data.screen === "group_dating") {
        router.push("/group-dating" as any);
      }
    });
    return () => {
      responseSubscription?.remove?.();
      tokenSubscription?.remove?.();
    };
  }, [token, isLoading]);

  return null;
}


function RootLayoutNav() {
  const pathname = usePathname();
  const { token } = useAuth();
  const { data: currentProfile } = useGetMe({
    query: { enabled: Boolean(token), retry: false } as any,
  });

  useEffect(() => {
    const accountStatus =
      (currentProfile as any)?.accountStatus ?? (currentProfile as any)?.account_status;
    if (accountStatus === "banned" && !pathname.endsWith("/appeal")) {
      router.replace("/(onboarding)/appeal");
      return;
    }

    // A member without the required two saved photos may only remain in
    // onboarding/profile setup; deep links into app features are redirected.
    const isOnboardingRoute =
      pathname === "/" ||
      pathname.includes("(onboarding)") ||
      pathname.startsWith("/onboarding") ||
      pathname.startsWith("/callback");
    if (token && currentProfile && !isOnboardingRoute) {
      const hasPersonal = Boolean(
        (currentProfile as any).fullName?.trim() &&
        ((currentProfile as any).dateOfBirth || (currentProfile as any).age) &&
        (currentProfile as any).gender?.trim()
      );
      if (!hasPersonal) {
        router.replace("/(onboarding)/personal");
        return;
      }

      const photoCount = Number(
        (currentProfile as any).photoCount ??
        (currentProfile as any).photo_count ??
        0
      );
      const onboardingComplete = Boolean(
        (currentProfile as any).onboardingComplete ??
        (currentProfile as any).onboarding_complete
      );
      const hasIntent = Boolean(
        (currentProfile as any).primaryIntent ??
        (currentProfile as any).primary_intent
      );
      if (photoCount < 2 || !onboardingComplete || !hasIntent) {
        router.replace("/(onboarding)/occupation");
      }
    }
  }, [currentProfile, pathname, token]);

  useEffect(() => {
    async function loadSavedLanguage() {
      try {
        const stored = await AsyncStorage.getItem("@kin_language");
        if (stored === "en" || stored === "rw") {
          await changeLanguage(stored as SupportedLanguage);
        } else {
          const deviceLang = Localization.getLocales()?.[0]?.languageCode;
          const initial = deviceLang === "rw" ? "rw" : "en";
          await changeLanguage(initial);
        }
      } catch {
        // Fallback default is en
      }
    }
    loadSavedLanguage();
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <PushRegistrar />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="match/[matchId]" options={{ headerShown: false }} />
        <Stack.Screen name="call/[matchId]" options={{ headerShown: false }} />
        <Stack.Screen name="moderation/review" options={{ headerShown: false }} />
        <Stack.Screen name="+not-found" />
        <Stack.Screen name="callback" />
        <Stack.Screen name="profile-preview" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

function WaitForAuthToken({ children }: { children: React.ReactNode }) {
  const { token, isLoading } = useAuth();

  // Global circuit breaker: keep API queries from firing until auth restore settles.
  if (isLoading) return <>{children}</>;

  // If token is still missing, still render the shell (so onboarding/login can work),
  // but protected queries should be disabled in their respective hooks.
  return <>{children}</>;
}



export default function RootLayout() {
  React.useEffect(() => {
    if (Platform.OS !== "web" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    // Register only the KINN PWA worker; it caches static app assets, never private/API data.
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.warn("[pwa] Service worker registration failed.", error);
    });
  }, []);


  const [fontsLoaded, fontError] = useFonts({
    ...Feather.font,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
  });

  const [splashTimedOut, setSplashTimedOut] = React.useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setSplashTimedOut(true);
      SplashScreen.hideAsync().catch(() => {});
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError || splashTimedOut) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, splashTimedOut]);

  if (Platform.OS !== "web" && !fontsLoaded && !fontError && !splashTimedOut) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <WaitForAuthToken>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <KeyboardProvider>
                  <RootLayoutNav />
                </KeyboardProvider>
              </GestureHandlerRootView>
            </WaitForAuthToken>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
