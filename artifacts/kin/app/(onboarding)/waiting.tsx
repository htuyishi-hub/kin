import { useGetMe } from "@workspace/api-client-react";
import { router } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";
import { useColors } from "@/hooks/useColors";

export default function WaitingScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const { t } = useTranslation();
  const { data: profile, isLoading } = useGetMe();
  const accountStatus = (profile as any)?.accountStatus ?? (profile as any)?.account_status ?? "active";
  const restricted = accountStatus === "banned" || accountStatus === "suspended";
  const profileMissing = !isLoading && !profile;
  const photoCount = Number((profile as any)?.photoCount ?? (profile as any)?.photo_count ?? 0);
  const onboardingComplete = Boolean((profile as any)?.onboardingComplete ?? (profile as any)?.onboarding_complete);

  useEffect(() => {
    if (profileMissing) {
      router.replace("/(onboarding)/personal");
      return;
    }
    if (!isLoading && profile && !restricted) {
      router.replace(photoCount < 2 || !onboardingComplete ? "/(onboarding)/occupation" : "/(tabs)");
    }
  }, [isLoading, profile, profileMissing, restricted, photoCount, onboardingComplete]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: isWeb ? 67 : insets.top + 24, paddingBottom: isWeb ? 34 : insets.bottom + 24 }]}>
      {isLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : profileMissing ? (
        <Text style={[styles.body, { color: colors.mutedForeground }]}>{t("common.networkError")}</Text>
      ) : restricted ? (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>{t("waiting.accountUnavailable")}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{t("waiting.contactSupport")}</Text>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>{t("waiting.accountReady")}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{t("waiting.accountReadyDescription")}</Text>
          <TouchableOpacity style={[styles.button, { backgroundColor: colors.primary }]} onPress={() => router.replace(photoCount < 2 || !onboardingComplete ? "/(onboarding)/occupation" : "/(tabs)")}>
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>{t("common.continue")}</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24, alignItems: "center", justifyContent: "center", gap: 16 },
  title: { fontFamily: "Inter_700Bold", fontSize: 26, textAlign: "center" },
  body: { fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 22, textAlign: "center", maxWidth: 420 },
  button: { minWidth: 180, paddingVertical: 15, paddingHorizontal: 24, borderRadius: 14, alignItems: "center" },
  buttonText: { fontFamily: "Inter_700Bold", fontSize: 15 },
});
