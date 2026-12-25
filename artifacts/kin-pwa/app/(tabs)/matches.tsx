import { Feather } from "@expo/vector-icons";
import { useGetMatches } from "@workspace/api-client-react";
import { router } from "expo-router";
import React, { useState } from "react";
import { Alert } from "react-native";
import { useAuth } from "@/contexts/AuthContext";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";

import { useColors } from "@/hooks/useColors";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { KLogo } from "@/components/KLogo";

export default function MatchesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const { t } = useTranslation();

  const { data: matches = [], isLoading, refetch } = useGetMatches({ query: { refetchInterval: 15000 } as any });
  const { token } = useAuth();
  const [controlBusyId, setControlBusyId] = useState<string | null>(null);
  const apiBaseUrl = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ?? (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

  const handleMatchControl = async (matchId: string, action: "extend" | "revive") => {
    if (!token || controlBusyId) return;
    setControlBusyId(matchId);
    try {
      const response = await fetch(`${apiBaseUrl}/api/matches/${matchId}/${action}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || (action === "extend" ? "Could not extend this match." : "Could not revive this match."));
      await refetch();
    } catch (error) {
      Alert.alert("KINN", error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setControlBusyId(null);
    }
  };

  const tabBarHeight = Platform.OS === "web" ? 84 : (Platform.OS === "ios" ? 90 : 70);
  const paddingTop = isWeb ? 12 : insets.top + 8;
  const paddingBottom = tabBarHeight + (isWeb ? 0 : insets.bottom);

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop, paddingHorizontal: 24 }]}>
        <View style={{ gap: 3, flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.foreground }]}>Chats</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Your connections and conversations</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open notifications" onPress={() => router.push("/notifications" as any)} style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
          <Feather name="bell" size={19} color={colors.foreground} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={matches}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: paddingBottom + 16, paddingHorizontal: 16 }}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!!matches.length}
        ListHeaderComponent={
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open KINN Help support chat"
            activeOpacity={0.82}
            onPress={() => router.push("/support" as any)}
            style={[styles.supportItem, { backgroundColor: colors.card, borderColor: colors.primary }]}
          >
            <View style={styles.supportLogo}>
              <KLogo size={42} color="#FFC629" />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Text style={[styles.matchName, { color: colors.foreground }]}>KINN</Text>
                <View style={{ backgroundColor: colors.primary, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}>
                  <Text style={{ color: colors.primaryForeground, fontSize: 9, fontFamily: "Inter_700Bold" }}>OFFICIAL SUPPORT</Text>
                </View>
              </View>
              <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Ask a question or report an issue</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
          </TouchableOpacity>
        }
        ListEmptyComponent={
          <View style={[styles.empty, { paddingTop: 60 }]}>
            <Feather name="message-circle" size={48} color={colors.muted} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{t("matches.noMatches")}</Text>
            <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
              {t("matches.keepSwiping")}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const phase = item.conversationPhase ?? 1;
          const hoursLeft = item.expiresAt
            ? Math.max(0, Math.round((new Date(item.expiresAt).getTime() - Date.now()) / 3600000))
            : null;

          return (
            <TouchableOpacity
              style={[styles.matchItem, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => router.push(`/match/${item.id}` as any)}
              activeOpacity={0.8}
            >
              <View style={{ marginRight: 14 }}>
                <ProfilePhoto
                  url={(item as any).otherUserPrimaryPhoto ?? null}
                  size={52}
                  borderRadius={26}
                />
              </View>
              <View style={styles.matchInfo}>
                <View style={styles.matchTop}>
                  <Text style={[styles.matchName, { color: colors.foreground }]}>
                    {item.otherUserName}
                    {item.otherUserAge ? `, ${item.otherUserAge}` : ""}
                  </Text>
                  <Text style={[styles.matchTime, { color: colors.mutedForeground }]}>
                    {hoursLeft === null ? t("matches.conversationOpen") : t("matches.hoursLeft", { count: hoursLeft })}
                  </Text>
                </View>
                <View style={styles.matchBottom}>
                  <View style={[styles.phaseBadge, { backgroundColor: colors.secondary }]}>
                    <Text style={[styles.phaseText, { color: colors.primary }]}>
                      {t("matches.phase", { phase })}
                    </Text>
                  </View>
                  {item.unreadCount > 0 && (
                    <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
                      <Text style={[styles.unreadText, { color: colors.primaryForeground }]}>
                        {item.unreadCount}
                      </Text>
                    </View>
                  )}
                  {(item.status === "expired" || (hoursLeft === 0 && item.status !== "active")) && !(item as any).isRevived && (
                    <TouchableOpacity onPress={() => void handleMatchControl(item.id, "revive")} disabled={controlBusyId === item.id} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: colors.primary }}>
                      <Text style={{ color: colors.primaryForeground, fontSize: 10, fontFamily: "Inter_700Bold" }}>{controlBusyId === item.id ? "…" : "Revive 72h"}</Text>
                    </TouchableOpacity>
                  )}
                  {item.status === "active" && hoursLeft !== null && hoursLeft <= 24 && !(item as any).isExtended && (
                    <TouchableOpacity onPress={() => void handleMatchControl(item.id, "extend")} disabled={controlBusyId === item.id} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: colors.secondary }}>
                      <Text style={{ color: colors.foreground, fontSize: 10, fontFamily: "Inter_700Bold" }}>{controlBusyId === item.id ? "…" : "Extend 24h"}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: { paddingBottom: 8 },
  headerTitle: { fontFamily: "Inter_700Bold", fontSize: 28, letterSpacing: -0.5 },
  vouchBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  vouchBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  vouchBadgeText: { fontFamily: "Inter_700Bold", fontSize: 13 },
  vouchBannerTitle: { fontFamily: "Inter_600SemiBold", fontSize: 15 },
  vouchBannerSub: { fontFamily: "Inter_400Regular", fontSize: 13 },
  supportItem: { flexDirection: "row", alignItems: "center", gap: 12, padding: 13, borderRadius: 16, borderWidth: 1, marginTop: 4, marginBottom: 12 },
  supportLogo: { width: 52, height: 52, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#101010" },
  matchItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
  },
  matchInfo: { flex: 1, gap: 6 },
  matchTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  matchName: { fontFamily: "Inter_600SemiBold", fontSize: 16 },
  matchTime: { fontFamily: "Inter_400Regular", fontSize: 12 },
  matchBottom: { flexDirection: "row", alignItems: "center", gap: 8 },
  phaseBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  phaseText: { fontFamily: "Inter_600SemiBold", fontSize: 11 },
  unreadBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  unreadText: { fontFamily: "Inter_700Bold", fontSize: 11 },
  empty: { alignItems: "center", gap: 16, paddingHorizontal: 32 },
  emptyTitle: { fontFamily: "Inter_700Bold", fontSize: 22, textAlign: "center" },
  emptyBody: { fontFamily: "Inter_400Regular", fontSize: 15, textAlign: "center", lineHeight: 22 },
});
