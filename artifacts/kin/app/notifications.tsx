import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";

type Activity = {
  id: string;
  kind: "like" | "comment" | "compliment";
  title: string;
  detail: string;
  createdAt?: string;
  destination: "likes" | "social";
};

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : "https://kin-x81d.onrender.com");

export default function NotificationsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const [items, setItems] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    if (!token) {
      setLoading(false);
      setError("Sign in to see your notifications.");
      return;
    }
    refresh ? setRefreshing(true) : setLoading(true);
    setError("");
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const endpoints = [
        fetch(`${apiBaseUrl}/api/likes/received`, { headers }),
        fetch(`${apiBaseUrl}/api/posts/notifications`, { headers }),
        fetch(`${apiBaseUrl}/api/photos/compliments`, { headers }),
      ];
      const responses = await Promise.all(endpoints);
      const failures = responses.filter((response) => !response.ok);
      if (failures.length === responses.length) throw new Error("Notifications could not be loaded. Please try again.");

      const [likesData, postsData, complimentsData] = await Promise.all(
        responses.map((response) => response.ok ? response.json() : Promise.resolve(null))
      );
      const next: Activity[] = [];

      for (const person of Array.isArray(likesData?.admirers) ? likesData.admirers : []) {
        next.push({
          id: `like:${person.id}`,
          kind: "like",
          title: person.displayName || person.firstName || "Someone",
          detail: person.isGoldenBid ? "sent you a Golden Bid" : "liked your profile",
          createdAt: person.createdAt,
          destination: "likes",
        });
      }

      for (const activity of Array.isArray(postsData) ? postsData : []) {
        const isComment = activity.type === "comment";
        next.push({
          id: `post:${activity.id}`,
          kind: isComment ? "comment" : "like",
          title: activity.actorName || "A KINN member",
          detail: isComment
            ? `commented: ${String(activity.text || "").slice(0, 100)}`
            : "liked your post",
          createdAt: activity.createdAt || new Date().toISOString(),
          destination: "social",
        });
      }

      for (const compliment of Array.isArray(complimentsData) ? complimentsData : []) {
        next.push({
          id: `compliment:${compliment.id}`,
          kind: "compliment",
          title: compliment.senderFirstName || "Someone",
          detail: compliment.commentText || "sent you a photo compliment",
          createdAt: compliment.createdAt,
          destination: "likes",
        });
      }

      next.sort((a, b) => (b.createdAt ? new Date(b.createdAt).getTime() : 0) - (a.createdAt ? new Date(a.createdAt).getTime() : 0));
      setItems(next);
      // Mark activity as read only after the activity feed has loaded successfully.
      await fetch(`${apiBaseUrl}/api/notifications/read`, { method: "POST", headers });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const formatTime = (value: string) => {
    if (!value) return "";\n    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const delta = Date.now() - date.getTime();
    if (delta < 60_000) return "Just now";
    if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
    if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
    return date.toLocaleDateString();
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: Platform.OS === "web" ? 12 : insets.top + 8 }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.heading, { color: colors.foreground }]}>Notifications</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Your latest KINN activity</Text>
        </View>
        <Pressable onPress={() => void load(true)} hitSlop={12}>
          <Feather name="refresh-cw" size={19} color={colors.primary} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : error ? (
        <View style={styles.center}>
          <Feather name="alert-circle" size={34} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{error}</Text>
          <Pressable onPress={() => void load()} style={[styles.retry, { backgroundColor: colors.primary }]}>
            <Text style={{ color: "#111", fontWeight: "700" }}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28, flexGrow: 1 }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Feather name="bell" size={42} color={colors.mutedForeground} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>You're all caught up</Text>
              <Text style={{ color: colors.mutedForeground, textAlign: "center" }}>New likes, compliments and Social activity will appear here.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const icon = item.kind === "comment" ? "message-circle" : item.kind === "compliment" ? "gift" : "heart";
            return (
              <Pressable
                onPress={() => router.push(item.destination === "social" ? "/(tabs)/social" : "/(tabs)/admirers")}
                style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={[styles.icon, { backgroundColor: colors.secondary }]}>
                  <Feather name={icon as any} size={19} color={colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.title, { color: colors.foreground }]}>{item.title}</Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{item.detail}</Text>
                </View>
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{formatTime(item.createdAt)}</Text>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1 },
  back: { width: 34, height: 40, justifyContent: "center" },
  heading: { fontSize: 23, fontFamily: "Fraunces_700Bold" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 28 },
  emptyTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  retry: { paddingHorizontal: 22, paddingVertical: 11, borderRadius: 22, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 10 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 14, fontWeight: "700" },
});
