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
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";

type Preferences = { messageNotificationsEnabled: boolean; activityNotificationsEnabled: boolean; pushNotificationsEnabled: boolean };

type Activity = {
  id: string;
  type: "like" | "comment" | "compliment" | "message" | "golden_bid" | "post_like" | "profile_search" | "group_message" | "group_direct_chat_request" | "group_match";
  title: string;
  detail?: string;
  body?: string;
  createdAt?: string;
  destination: "likes" | "social" | "profile" | "chat" | "group_chat";
  matchId?: string;
  groupMatchId?: string;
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
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [showPreferences, setShowPreferences] = useState(false);
  const [savingPreference, setSavingPreference] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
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
      const [feedResponse, prefsResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/notifications/feed?limit=30`, { headers }),
        fetch(`${apiBaseUrl}/api/notifications/preferences`, { headers }),
      ]);
      if (!feedResponse.ok) throw new Error("Notifications could not be loaded. Please try again.");
      const feed = await feedResponse.json();
      if (!Array.isArray(feed.items)) throw new Error("Invalid notification response.");
      setItems(feed.items);
      setNextCursor(typeof feed.nextCursor === "string" ? feed.nextCursor : null);
      if (prefsResponse.ok) setPreferences(await prefsResponse.json());
      const readResponse = await fetch(`${apiBaseUrl}/api/notifications/read`, { method: "POST", headers });
      if (!readResponse.ok) setError("Activity loaded, but unread status could not be updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  const updatePreference = async (key: keyof Preferences, value: boolean) => {
    if (!token || !preferences || savingPreference) return;
    const previous = preferences;
    setPreferences({ ...previous, [key]: value });
    setSavingPreference(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/notifications/preferences`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (!response.ok) throw new Error("Could not save notification preference.");
      setPreferences(await response.json());
    } catch {
      setPreferences(previous);
      setError("A notification preference could not be saved. Please try again.");
    } finally { setSavingPreference(false); }
  };

  const loadMore = async () => {
    if (!token || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/notifications/feed?limit=30&before=${encodeURIComponent(nextCursor)}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error("Could not load older notifications.");
      const page = await response.json();
      if (!Array.isArray(page.items)) throw new Error("Invalid notification response.");
      setItems(current => [...current, ...page.items.filter((item: Activity) => !current.some(existing => existing.id === item.id))]);
      setNextCursor(typeof page.nextCursor === "string" ? page.nextCursor : null);
    } catch { setError("Could not load older notifications. Try again."); }
    finally { setLoadingMore(false); }
  };


  const formatTime = (value?: string) => {
    if (!value) return "";
    const date = new Date(value);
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
        <Pressable onPress={() => setShowPreferences((value) => !value)} hitSlop={12} accessibilityLabel="Notification preferences">
          <Feather name="settings" size={20} color={colors.primary} />
        </Pressable>
        <Pressable onPress={() => void load(true)} hitSlop={12} accessibilityLabel="Refresh notifications">
          <Feather name="refresh-cw" size={19} color={colors.foreground} />
        </Pressable>
      </View>

      {showPreferences && (
        <View style={[styles.preferences, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.foreground }]}>Notification preferences</Text>
          {preferences ? ([
            ["messageNotificationsEnabled", "Chat messages"],
            ["activityNotificationsEnabled", "Likes and Social activity"],
            ["pushNotificationsEnabled", "Push alerts on this device"],
          ] as const).map(([key, label]) => (
            <View key={key} style={styles.preferenceRow}>
              <Text style={{ color: colors.foreground, flex: 1 }}>{label}</Text>
              <Switch value={preferences[key]} disabled={savingPreference} onValueChange={value => void updatePreference(key, value)} />
            </View>
          )) : <ActivityIndicator color={colors.primary} />}
        </View>
      )}
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : error && items.length === 0 ? (
        <View style={styles.center}>
          <Feather name="alert-circle" size={34} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{error}</Text>
          <Pressable onPress={() => void load()} style={[styles.retry, { backgroundColor: colors.primary }]}>
            <Text style={{ color: "#111", fontWeight: "700" }}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <>
        {!!error && <Text style={{ color: "#E06B6B", paddingHorizontal: 16, paddingTop: 8, fontSize: 12 }}>{error}</Text>}
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : null}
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
            const icon = (item.type === "group_message" || item.type === "group_direct_chat_request" || item.type === "group_match") ? "users" : item.type === "message" ? "message-circle" : item.type === "comment" ? "message-square" : item.type === "compliment" ? "gift" : "heart";
            return (
              <Pressable
                onPress={() => item.destination === "chat" && item.matchId ? router.push({ pathname: "/match/[matchId]", params: { matchId: item.matchId } }) : item.destination === "group_chat" && item.groupMatchId ? router.push({ pathname: "/group-dating", params: { matchId: item.groupMatchId } }) : router.push(item.destination === "social" ? "/(tabs)/social" : item.destination === "profile" ? "/(tabs)/profile" : "/(tabs)/admirers")}
                style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={[styles.icon, { backgroundColor: colors.secondary }]}>
                  <Feather name={icon as any} size={19} color={colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.title, { color: colors.foreground }]}>{item.title}</Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{item.body ?? item.detail}</Text>
                </View>
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{formatTime(item.createdAt)}</Text>
              </Pressable>
            );
          }}
        />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  preferences: { margin: 14, padding: 14, borderRadius: 16, borderWidth: 1 },
  preferenceRow: { minHeight: 52, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#555" },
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
