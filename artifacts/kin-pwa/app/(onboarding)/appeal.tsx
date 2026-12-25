import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";

import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : "https://kin-x81d.onrender.com");

export default function AccountAppealScreen() {
  const { t } = useTranslation();
  const { token, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [explanation, setExplanation] = useState("");
  const [appealPending, setAppealPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      router.replace("/(onboarding)/welcome");
      return;
    }
    let active = true;
    void fetch(`${apiBaseUrl}/api/account-appeals/mine`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("APPEAL_STATUS_FAILED");
        const appeal = await response.json();
        if (active) setAppealPending(appeal?.status === "pending");
      })
      .catch(() => {
        if (active) setError(t("appeal.failed"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, t]);

  async function submitAppeal() {
    if (!token || explanation.trim().length < 10 || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/account-appeals`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ explanation: explanation.trim() }),
      });
      if (response.status === 409) {
        setAppealPending(true);
        return;
      }
      if (!response.ok) throw new Error("APPEAL_SUBMISSION_FAILED");
      setAppealPending(true);
      setExplanation("");
    } catch {
      setError(t("appeal.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: Colors.night }}
    >
      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}>
        <View style={{ width: "100%", maxWidth: 480, alignSelf: "center", gap: 18 }}>
          <Text style={{ color: Colors.bone, fontSize: 24, fontFamily: "Fraunces_700Bold" }}>
            {t("appeal.title")}
          </Text>

          {loading ? (
            <ActivityIndicator color={Colors.gold} />
          ) : appealPending ? (
            <Text style={{ color: Colors.gold, fontSize: 15, fontFamily: "Inter_600SemiBold" }}>
              {t("appeal.pending")}
            </Text>
          ) : (
            <>
              <Text style={{ color: Colors.boneDim, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("appeal.reason")}
              </Text>
              <TextInput
                value={explanation}
                onChangeText={setExplanation}
                placeholder={t("appeal.placeholder")}
                placeholderTextColor={Colors.boneGhost}
                multiline
                maxLength={1000}
                textAlignVertical="top"
                style={{
                  minHeight: 150,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: Colors.divider,
                  borderRadius: 16,
                  backgroundColor: Colors.ink,
                  color: Colors.bone,
                  fontFamily: "Inter_400Regular",
                  fontSize: 15,
                }}
              />
              {explanation.trim().length > 0 && explanation.trim().length < 10 ? (
                <Text style={{ color: "#FF8A8A", fontSize: 12 }}>{t("appeal.tooShort")}</Text>
              ) : null}
              {error ? <Text style={{ color: "#FF8A8A", fontSize: 13 }}>{error}</Text> : null}
              <TouchableOpacity
                onPress={() => void submitAppeal()}
                disabled={submitting || explanation.trim().length < 10}
                style={{
                  minHeight: 48,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 14,
                  backgroundColor: Colors.gold,
                  opacity: submitting || explanation.trim().length < 10 ? 0.5 : 1,
                }}
              >
                {submitting ? (
                  <ActivityIndicator color={Colors.night} />
                ) : (
                  <Text style={{ color: Colors.night, fontSize: 14, fontFamily: "Inter_700Bold" }}>
                    {t("appeal.submit")}
                  </Text>
                )}
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity onPress={() => void signOut()} style={{ alignSelf: "flex-start", paddingVertical: 8 }}>
            <Text style={{ color: Colors.boneDim, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
              {t("appeal.signOut")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
