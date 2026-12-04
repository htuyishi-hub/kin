import React from "react";
import { Pressable } from "react-native";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PostsFeed } from "@/components/PostsFeed";
import { StoriesBar } from "@/components/StoriesBar";
import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : "https://kin-x81d.onrender.com");

export default function SocialScreen() {
  const insets = useSafeAreaInsets();
  const { token, userId } = useAuth();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.brand}>KINN</Text>
          <Text style={styles.subtitle}>Your people. Your moments.</Text>
        </View>
        <Pressable onPress={() => router.push("/group-dating")} style={styles.groupDatingButton}>
          <Text style={styles.groupDatingText}>Double Date</Text>
        </Pressable>
      </View>
      <StoriesBar />
      <View style={styles.feed}>
        <PostsFeed apiBaseUrl={API_BASE_URL} token={token} userId={userId ?? null} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.night,
  },
  groupDatingButton: { backgroundColor: Colors.primary, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 },
  groupDatingText: { color: "#111", fontWeight: "700", fontSize: 12 },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  brand: {
    color: Colors.trust,
    fontFamily: "Fraunces_700Bold",
    fontSize: 25,
    letterSpacing: 1,
  },
  subtitle: {
    color: Colors.boneDim,
    fontFamily: "Inter_400Regular",
    fontSize: 11,
  },
  feed: {
    flex: 1,
  },
});
