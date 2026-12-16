import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGetMe } from "@workspace/api-client-react";
import { useTranslation } from "@workspace/i18n";
import { KLogo } from "@/components/KLogo";
import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";

type MarriageRecommendation = {
  id: string;
  firstName: string;
  age: number | null;
  location: string;
  photos: string[];
  bio?: string | null;
};

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

export default function SeriousScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { t } = useTranslation();
  const { data: profile, refetch: refetchProfile } = useGetMe();
  const [recommendations, setRecommendations] = useState<MarriageRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [introduction, setIntroduction] = useState("");
  const [preferredGender, setPreferredGender] = useState("any");
  const [minAge, setMinAge] = useState("18");
  const [maxAge, setMaxAge] = useState("99");
  const [distance, setDistance] = useState("100");
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);

  const hasAccess = Boolean(profile?.marriageRoomUntil && new Date(profile.marriageRoomUntil).getTime() > Date.now());
  const accessExpiry = useMemo(
    () => profile?.marriageRoomUntil ? new Date(profile.marriageRoomUntil) : null,
    [profile?.marriageRoomUntil],
  );

  const refreshPaymentStatus = useCallback(async () => {
    if (!token) return;
    const response = await fetch(`${apiBaseUrl}/api/payments`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error("PAYMENTS_FETCH_FAILED");
    const payments = await response.json();
    setPaymentPending(Array.isArray(payments) && payments.some((payment: any) =>
      payment.productType === "marriage_room_access" && payment.status === "pending",
    ));
  }, [token]);

  useEffect(() => {
    void refreshPaymentStatus().catch(() => Alert.alert(t("errors.generic")));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refetchProfile();
        void refreshPaymentStatus().catch(() => Alert.alert(t("errors.generic")));
      }
    });
    return () => subscription.remove();
  }, [refetchProfile, refreshPaymentStatus, t]);

  useEffect(() => {
    setPreferredGender(profile?.preferredGender ?? "any");
    setMinAge(String(profile?.preferredMinAge ?? 18));
    setMaxAge(String(profile?.preferredMaxAge ?? 99));
    setDistance(String(profile?.preferredDistanceKm ?? 100));
  }, [profile?.preferredGender, profile?.preferredMinAge, profile?.preferredMaxAge, profile?.preferredDistanceKm]);

  const loadRecommendations = useCallback(async () => {
    if (!token || !hasAccess) {
      setRecommendations([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/match-queue?room=marriage`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("MARRIAGE_QUEUE_FAILED");
      const result = await response.json();
      setRecommendations(Array.isArray(result) ? result : []);
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setLoading(false);
    }
  }, [hasAccess, t, token]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  const startMembership = async () => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/payments/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ productType: "marriage_room_access" }),
      });
      if (!response.ok) throw new Error("PAYMENT_REQUEST_FAILED");
      const payment = await response.json();
      setPaymentPending(true);
      if (payment.ussdDialerUrl) await Linking.openURL(payment.ussdDialerUrl);
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  const savePreferences = async () => {
    if (!token || savingPreferences) return;
    const min = Number(minAge);
    const max = Number(maxAge);
    const km = Number(distance);
    if (!Number.isInteger(min) || !Number.isInteger(max) || !Number.isInteger(km) || min < 18 || max > 99 || min > max || km < 1 || km > 500) {
      Alert.alert(t("marriage.invalidPreferences"));
      return;
    }
    setSavingPreferences(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          preferredGender,
          preferredMinAge: min,
          preferredMaxAge: max,
          preferredDistanceKm: km,
        }),
      });
      if (!response.ok) throw new Error("PREFERENCES_SAVE_FAILED");
      await refetchProfile();
      await loadRecommendations();
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setSavingPreferences(false);
    }
  };

  const respond = async (targetUserId: string, liked: boolean) => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/${liked ? "interests" : "passes"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(liked
          ? { toUserId: targetUserId, reactionType: "serious", introduction: introduction.trim() }
          : { targetUserId, action: "hard_reject" }),
      });
      if (!response.ok) throw new Error("MATCH_RESPONSE_FAILED");
      const result = await response.json();
      setIntroduction("");
      setRecommendations((current) => current.filter((candidate) => candidate.id !== targetUserId));
      if (result.matchCreated && result.matchId) router.push(`/match/${result.matchId}` as any);
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 32, paddingHorizontal: 20 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <KLogo size={24} color={Colors.gold} />
        <Text style={styles.headerTitle}>{t("marriage.title")}</Text>
      </View>

      {!hasAccess ? (
        <View style={styles.membership}>
          <Text style={styles.title}>{t("marriage.membershipTitle")}</Text>
          <Text style={styles.price}>{t("marriage.price")}</Text>
          <Text style={styles.duration}>{t("marriage.duration")}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={startMembership} disabled={busy || paymentPending}>
            <Text style={styles.primaryButtonText}>
              {busy ? t("common.loading") : paymentPending ? t("marriage.paymentPending") : t("marriage.join")}
            </Text>
          </TouchableOpacity>
          {paymentPending ? (
            <TouchableOpacity onPress={() => { void refreshPaymentStatus(); void refetchProfile(); }}>
              <Text style={styles.duration}>{t("marriage.refreshStatus")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <>
          <Text style={styles.expiry}>
            {t("marriage.activeUntil", { date: accessExpiry?.toLocaleDateString() ?? "" })}
          </Text>

          <View style={styles.preferences}>
            <Text style={styles.sectionTitle}>{t("marriage.preferences")}</Text>
            <View style={styles.genderRow}>
              {(["any", "Female", "Male"] as const).map((gender) => (
                <TouchableOpacity
                  key={gender}
                  onPress={() => setPreferredGender(gender)}
                  style={[styles.choice, preferredGender === gender && styles.selectedChoice]}
                >
                  <Text style={[styles.choiceText, preferredGender === gender && styles.selectedChoiceText]}>
                    {t(`marriage.gender.${gender}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.inputRow}>
              <View style={styles.preferenceField}>
                <Text style={styles.fieldLabel}>{t("marriage.minAge")}</Text>
                <TextInput value={minAge} onChangeText={setMinAge} keyboardType="number-pad" style={styles.preferenceInput} accessibilityLabel={t("marriage.minAge")} />
              </View>
              <View style={styles.preferenceField}>
                <Text style={styles.fieldLabel}>{t("marriage.maxAge")}</Text>
                <TextInput value={maxAge} onChangeText={setMaxAge} keyboardType="number-pad" style={styles.preferenceInput} accessibilityLabel={t("marriage.maxAge")} />
              </View>
              <View style={styles.preferenceField}>
                <Text style={styles.fieldLabel}>{t("marriage.maxDistance")}</Text>
                <TextInput value={distance} onChangeText={setDistance} keyboardType="number-pad" style={styles.preferenceInput} accessibilityLabel={t("marriage.maxDistance")} />
              </View>
            </View>
            <TouchableOpacity style={styles.secondaryButton} onPress={savePreferences} disabled={savingPreferences}>
              <Text style={styles.secondaryButtonText}>{savingPreferences ? t("common.loading") : t("common.save")}</Text>
            </TouchableOpacity>
          </View>

          {loading ? <ActivityIndicator color={Colors.gold} style={{ marginTop: 32 }} /> : recommendations.length === 0 ? (
            <Text style={styles.empty}>{t("marriage.noRecommendations")}</Text>
          ) : recommendations.map((candidate) => (
            <View key={candidate.id} style={styles.card}>
              {candidate.photos[0] ? <Image source={{ uri: candidate.photos[0] }} style={styles.photo} /> : null}
              <Text style={styles.candidateName}>
                {candidate.firstName}{candidate.age ? `, ${candidate.age}` : ""}
              </Text>
              <Text style={styles.location}>{candidate.location}</Text>
              {candidate.bio ? <Text style={styles.bio}>{candidate.bio}</Text> : null}
              <TextInput
                value={introduction}
                onChangeText={setIntroduction}
                placeholder={t("marriage.introductionPlaceholder")}
                placeholderTextColor={Colors.boneGhost}
                maxLength={300}
                style={styles.introduction}
              />
              <View style={styles.actions}>
                <TouchableOpacity style={styles.passButton} onPress={() => void respond(candidate.id, false)} disabled={busy}>
                  <Text style={styles.actionText}>{t("marriage.pass")}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryButton} onPress={() => void respond(candidate.id, true)} disabled={busy}>
                  <Text style={styles.primaryButtonText}>{t("marriage.introduce")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.night },
  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 24 },
  headerTitle: { fontFamily: "Inter_700Bold", fontSize: 20, color: Colors.bone },
  membership: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 80 },
  title: { fontFamily: "Fraunces_700Bold", color: Colors.bone, fontSize: 24, textAlign: "center" },
  price: { fontFamily: "Inter_700Bold", color: Colors.gold, fontSize: 22 },
  duration: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 14 },
  primaryButton: { backgroundColor: Colors.gold, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", flex: 1 },
  primaryButtonText: { color: Colors.night, fontFamily: "Inter_700Bold", fontSize: 14 },
  expiry: { color: Colors.trust, fontFamily: "Inter_600SemiBold", fontSize: 13, marginBottom: 14 },
  preferences: { backgroundColor: Colors.inkRaised, borderRadius: 18, padding: 16, gap: 12, marginBottom: 20 },
  sectionTitle: { color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 15 },
  genderRow: { flexDirection: "row", gap: 8 },
  choice: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center", borderWidth: 1, borderColor: Colors.divider },
  selectedChoice: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  choiceText: { color: Colors.boneDim, fontFamily: "Inter_600SemiBold", fontSize: 12 },
  selectedChoiceText: { color: Colors.night },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  preferenceField: { flex: 1, gap: 4 },
  fieldLabel: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 10 },
  preferenceInput: { flex: 1, backgroundColor: Colors.night, borderRadius: 10, padding: 11, color: Colors.bone, textAlign: "center", fontFamily: "Inter_600SemiBold" },
  separator: { color: Colors.boneDim },
  secondaryButton: { backgroundColor: Colors.ink, paddingVertical: 11, borderRadius: 10, alignItems: "center" },
  secondaryButtonText: { color: Colors.bone, fontFamily: "Inter_600SemiBold" },
  empty: { color: Colors.boneDim, textAlign: "center", marginTop: 36, fontFamily: "Inter_400Regular" },
  card: { backgroundColor: Colors.inkRaised, borderRadius: 20, padding: 14, marginBottom: 16, gap: 8 },
  photo: { width: "100%", height: 360, borderRadius: 14, backgroundColor: Colors.ink },
  candidateName: { color: Colors.bone, fontFamily: "Fraunces_700Bold", fontSize: 22 },
  location: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 13 },
  bio: { color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 14 },
  introduction: { minHeight: 44, backgroundColor: Colors.night, borderRadius: 10, paddingHorizontal: 12, color: Colors.bone, fontFamily: "Inter_400Regular" },
  actions: { flexDirection: "row", gap: 10 },
  passButton: { borderWidth: 1, borderColor: Colors.divider, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  actionText: { color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 14 },
});
