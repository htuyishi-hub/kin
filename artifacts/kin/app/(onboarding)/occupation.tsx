import {
  useGetMe,
  useCompleteOnboarding,
  getGetMeQueryKey,
  OnboardingRequestPrimaryGoal,
  OnboardingRequestGender,
} from "@workspace/api-client-react";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import { PhotoGrid, type PhotoSlot } from "@/components/PhotoGrid";

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ?? (process.env.EXPO_PUBLIC_DOMAIN ? "https://" + process.env.EXPO_PUBLIC_DOMAIN : "https://kin-x81d.onrender.com");
const EMPTY_SLOTS: PhotoSlot[] = Array.from({ length: 6 }, (_, sortOrder) => ({
  id: null, publicUrl: null, storagePath: null, isPrimary: false, sortOrder,
}));

const INTENT_VALUES: OnboardingRequestPrimaryGoal[] = [
  "Marriage",
  "Long-term partner",
  "Long-term, open to short",
  "Short-term, open to long",
  "Short-term fun",
  "New friends",
  "Still figuring it out",
];

function normalizeSavedIntent(value: unknown): OnboardingRequestPrimaryGoal | "" {
  if (typeof value !== "string") return "";
  if (value === "Serious") return "Long-term partner";
  if (value === "Casual") return "Short-term fun";
  return INTENT_VALUES.includes(value as OnboardingRequestPrimaryGoal)
    ? value as OnboardingRequestPrimaryGoal
    : "";
}

export default function OccupationScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const { t } = useTranslation();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const { data: profile } = useGetMe({ query: { refetchInterval: 0 } } as any);
  const { dateOfBirth, gender, fullName } = useLocalSearchParams<{
    dateOfBirth?: string;
    gender?: string;
    fullName?: string;
  }>();

  const [intent, setIntent] = useState<OnboardingRequestPrimaryGoal | "">("");
  const [photoSlots, setPhotoSlots] = useState<PhotoSlot[]>(EMPTY_SLOTS);
  const [photosLoading, setPhotosLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const savedIntent = normalizeSavedIntent((profile as any)?.primaryIntent);
    if (savedIntent) setIntent((current) => current || savedIntent);
  }, [(profile as any)?.primaryIntent]);

  useEffect(() => {
    let active = true;
    async function loadPhotos() {
      if (!token) {
        setPhotosLoading(false);
        return;
      }
      setPhotosLoading(true);
      try {
        const response = await fetch(API_URL + "/api/me/photos", {
          headers: { Authorization: "Bearer " + token },
        });
        if (!response.ok) throw new Error("PHOTOS_LOAD_FAILED");
        const rows = await response.json();
        if (!active) return;
        const ordered = (Array.isArray(rows) ? rows : [])
          .sort((a: any, b: any) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
        const slots = Array.from({ length: 6 }, (_, sortOrder) => {
          const photo = ordered[sortOrder];
          return photo
            ? {
                id: photo.id,
                publicUrl: photo.publicUrl ?? photo.url ?? null,
                storagePath: photo.storagePath ?? null,
                isPrimary: Boolean(photo.isPrimary),
                sortOrder,
              }
            : { id: null, publicUrl: null, storagePath: null, isPrimary: false, sortOrder };
        });
        setPhotoSlots(slots);
      } catch {
        if (active) setError(t("common.networkError"));
      } finally {
        if (active) setPhotosLoading(false);
      }
    }
    void loadPhotos();
    return () => { active = false; };
  }, [token]);

  const photoCount = useMemo(
    () => photoSlots.filter((slot) => Boolean(slot.id)).length,
    [photoSlots],
  );

  const intents = [
    { value: "Marriage", label: t("onboarding.occupation.seriousMarriage") },
    { value: "Long-term partner", label: t("onboarding.occupation.longTerm") },
    { value: "Long-term, open to short", label: t("onboarding.occupation.longTermOpenShort") },
    { value: "Short-term, open to long", label: t("onboarding.occupation.shortTermOpenLong") },
    { value: "Short-term fun", label: t("onboarding.occupation.casualDating") },
    { value: "New friends", label: t("onboarding.occupation.newFriends") },
    { value: "Still figuring it out", label: t("onboarding.occupation.figuringItOut") },
  ] as const;

  const { mutate: complete, isPending } = useCompleteOnboarding({
    mutation: {
      onSuccess: async () => {
        // Refresh photoCount/onboarding state before entering the protected app.
        await queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        router.replace("/(tabs)");
      },
      onError: (err: any) => setError(err?.data?.message ?? t("common.networkError")),
    },
  });

  function handleNext() {
    if (!intent) {
      setError(t("onboarding.occupation.selectIntent"));
      return;
    }
    if (photoCount < 2) {
      setError(t("onboarding.occupation.photoRequired"));
      return;
    }
    const resolvedName = fullName || (profile as any)?.fullName || "";
    const resolvedGender = gender || (profile as any)?.gender || "";
    const resolvedDateOfBirth = dateOfBirth || (profile as any)?.dateOfBirth || "";
    if (!resolvedName.trim() || !resolvedGender || !resolvedDateOfBirth) {
      setError(t("onboarding.occupation.personalDetailsRequired"));
      return;
    }
    setError("");
    complete({
      data: {
        primaryGoal: intent,
        fullName: resolvedName,
        gender: resolvedGender as OnboardingRequestGender,
        dateOfBirth: resolvedDateOfBirth,
      },
    });
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: isWeb ? 67 : insets.top + 24,
          paddingBottom: isWeb ? 34 : insets.bottom + 24,
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.step, { color: colors.mutedForeground }]}>{t("onboarding.occupation.step")}</Text>
      <Text style={[styles.title, { color: colors.foreground }]}>{t("onboarding.occupation.title")}</Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{t("onboarding.occupation.intentHint")}</Text>

      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>{t("onboarding.occupation.lookingFor")}</Text>
        <View style={styles.intentList}>
          {intents.map((item) => (
            <TouchableOpacity
              key={item.value}
              style={[
                styles.intentOption,
                {
                  borderColor: intent === item.value ? colors.primary : colors.border,
                  backgroundColor: intent === item.value ? colors.secondary : colors.card,
                },
              ]}
              onPress={() => { setIntent(item.value); setError(""); }}
              activeOpacity={0.8}
            >
              <View style={[styles.intentDot, { backgroundColor: intent === item.value ? colors.primary : colors.border }]} />
              <Text style={[styles.intentValue, { color: colors.foreground }]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>{t("onboarding.occupation.photoLabel")}</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{t("onboarding.occupation.photoHint")}</Text>
        {photosLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <PhotoGrid
            slots={photoSlots}
            onChange={(updated) => {
              setPhotoSlots(updated);
              void queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
            }}
          />
        )}
        <Text style={[styles.photoCount, { color: photoCount >= 2 ? colors.primary : colors.mutedForeground }]}>
          {photoCount}/6 · {t("onboarding.occupation.minimumPhotos")}
        </Text>
      </View>

      {error ? <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}

      <TouchableOpacity
        style={[styles.button, { backgroundColor: colors.primary, opacity: isPending || photosLoading || !intent || photoCount < 2 ? 0.5 : 1 }]}
        onPress={handleNext}
        disabled={isPending || photosLoading || !intent || photoCount < 2}
        activeOpacity={0.85}
      >
        {isPending ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>{t("onboarding.occupation.finish")}</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 24, gap: 20, maxWidth: 620, width: "100%", alignSelf: "center" },
  step: { fontFamily: "Inter_500Medium", fontSize: 13 },
  title: { fontFamily: "Inter_700Bold", fontSize: 28, letterSpacing: -0.5 },
  subtitle: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 21 },
  section: { gap: 12 },
  sectionLabel: { fontFamily: "Inter_600SemiBold", fontSize: 11, letterSpacing: 1 },
  intentList: { gap: 9 },
  intentOption: { flexDirection: "row", alignItems: "center", gap: 12, padding: 15, borderRadius: 13, borderWidth: 1 },
  intentDot: { width: 10, height: 10, borderRadius: 5 },
  intentValue: { fontFamily: "Inter_600SemiBold", fontSize: 15, flex: 1 },
  photoCount: { fontFamily: "Inter_600SemiBold", fontSize: 12 },
  error: { fontFamily: "Inter_400Regular", fontSize: 13 },
  button: { paddingVertical: 16, borderRadius: 14, alignItems: "center" },
  buttonText: { fontFamily: "Inter_700Bold", fontSize: 16 },
});
