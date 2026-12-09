import { useGetMe } from "@workspace/api-client-react";
import { router } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, Platform, View } from "react-native";

import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";

export default function IndexScreen() {
  const { token, isLoading: authLoading, signOut } = useAuth();
  const colors = useColors();

  const { data: profile, isLoading: profileLoading, error: profileError } = useGetMe({
    query: { enabled: !!token, retry: false } as any,
  });

  useEffect(() => {
    // If OAuth code/token params are in the URL on web, forward immediately to callback route
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const search = window.location.search;
      const hash = window.location.hash;
      if (search.includes("code=") || search.includes("error=") || hash.includes("access_token=")) {
        router.replace(("/callback" + search + hash) as any);
        return;
      }
    }

    if (authLoading || (token && profileLoading)) return;

    if (!token) {
      router.replace("/(onboarding)/welcome");
      return;
    }

    if (["banned", "suspended"].includes(String((profile as any)?.accountStatus ?? (profile as any)?.account_status ?? ""))) {
      router.replace("/(onboarding)/appeal");
      return;
    }

    // If profile request returns 401, the session is expired or invalid
    if (profileError) {
      const status = (profileError as any)?.status ?? (profileError as any)?.response?.status;
      if (status === 401) {
        signOut();
        router.replace("/(onboarding)/welcome");
        return;
      }
    }

    // Precise step-by-step onboarding progress resumption
    const hasPersonal = Boolean(
      profile?.fullName?.trim() &&
      ((profile as any)?.dateOfBirth || (profile as any)?.age) &&
      profile?.gender?.trim()
    );

    if (!hasPersonal) {
      router.replace("/(onboarding)/personal");
      return;
    }

    const photoCount = Number((profile as any)?.photoCount ?? (profile as any)?.photo_count ?? 0);
    const onboardingComplete = Boolean((profile as any)?.onboardingComplete ?? (profile as any)?.onboarding_complete);
    if (photoCount < 2 || !onboardingComplete) {
      router.replace("/(onboarding)/occupation");
      return;
    }

    // Identity review is separate from access. Unverified users keep the same app access.
    // Education, occupation, campus and community invitations are optional profile details.
    router.replace("/(tabs)");
  }, [authLoading, token, profileLoading, profile, profileError, signOut]);

  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}
