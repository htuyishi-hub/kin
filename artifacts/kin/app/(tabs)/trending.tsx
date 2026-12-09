import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  TextInput,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";

import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";

interface LeaderboardEntry {
  id: string;
  rank: number | null;
  firstName: string;
  zone: string;
  popularityScore: number;
  isSpotlight: boolean;
  isVerified: boolean;
  photoUrl: string | null;
}



export default function TrendingScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { t } = useTranslation();

  const [spotlight, setSpotlight] = useState<LeaderboardEntry[]>([]);
  const [topPodium, setTopPodium] = useState<LeaderboardEntry[]>([]);
  const [rankings, setRankings] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [activeProfileIndex, setActiveProfileIndex] = useState(0);
  const [commentTarget, setCommentTarget] = useState<LeaderboardEntry | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commenting, setCommenting] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const apiBaseUrl =
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.VITE_API_URL ??
    (process.env.EXPO_PUBLIC_DOMAIN
      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
      : "https://kin-x81d.onrender.com");

  const fetchBoard = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/leaderboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setSpotlight(Array.isArray(d.spotlight) ? d.spotlight : []);
        setTopPodium(Array.isArray(d.topPodium) ? d.topPodium : []);
        setRankings(Array.isArray(d.rankings) ? d.rankings : []);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const swipeProfiles = [...spotlight, ...topPodium, ...rankings].filter(
    (profile, index, list) => list.findIndex((candidate) => candidate.id === profile.id) === index,
  );
  const activeProfile = swipeProfiles[activeProfileIndex];

  function advanceSwipe() {
    setActiveProfileIndex((index) => index + 1);
  }

  async function handleSwipe(action: "like" | "pass") {
    if (!token || !activeProfile || swiping) return;
    setSwiping(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/${action === "like" ? "interests" : "passes"}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          action === "like"
            ? { toUserId: activeProfile.id, reactionType: "serious" }
            : { targetUserId: activeProfile.id, action: "soft_pass" },
        ),
      });
      if (!response.ok) {
        Alert.alert(t("errors.generic"));
        return;
      }
      const result = await response.json();
      Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
      if (result.matchId) {
        router.push(`/match/${result.matchId}`);
      }
      advanceSwipe();
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setSwiping(false);
    }
  }

  async function sendProfileComment() {
    if (!token || !commentTarget || !commentText.trim() || commenting) return;
    setCommenting(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/leaderboard/comment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUserId: commentTarget.id, commentText }),
      });
      if (!response.ok) {
        Alert.alert(t("errors.generic"));
        return;
      }
      setCommentText("");
      setCommentTarget(null);
      Alert.alert(t("leaderboard.commentSent"));
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setCommenting(false);
    }
  }

  async function handleVote(targetUserId: string) {
    if (!token) return;
    setVotingId(targetUserId);
    try {
      const res = await fetch(`${apiBaseUrl}/api/leaderboard/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUserId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ussdDialerUrl) {
          await Linking.openURL(data.ussdDialerUrl);
          return;
        }
        Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
        await fetchBoard();
      }
    } finally {
      setVotingId(null);
    }
  }

  async function handleShareStatus() {
    try {
      await Share.share({ message: t("leaderboard.shareText") });
    } catch {}
  }

  const podiumOrder = [topPodium[1], topPodium[0], topPodium[2]].filter(Boolean) as LeaderboardEntry[];

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Feather name="award" size={20} color={Colors.gold} />
          <Text style={styles.title}>{t("leaderboard.mostWanted")}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity style={styles.shareBtn} onPress={handleShareStatus} activeOpacity={0.85}>
            <Feather name="share-2" size={14} color="#3FB950" />
          </TouchableOpacity>
        </View>
      </View>

      <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 12, marginBottom: 10 }}>{t("leaderboard.allRwanda")}</Text>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.gold} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 100 }}>
          <View style={styles.swipeSection}>
            <Text style={styles.sectionLabel}>{t("leaderboard.mostWanted")}</Text>
            {activeProfile ? (
              <View
                style={styles.swipeCard}
                onTouchStart={(event) => {
                  touchStartX.current = event.nativeEvent.pageX;
                }}
                onTouchEnd={(event) => {
                  const startX = touchStartX.current;
                  touchStartX.current = null;
                  if (startX === null || Math.abs(event.nativeEvent.pageX - startX) < 90) return;
                  void handleSwipe(event.nativeEvent.pageX > startX ? "like" : "pass");
                }}
              >
                {activeProfile.photoUrl ? (
                  <Image source={{ uri: activeProfile.photoUrl }} style={styles.swipePhoto} />
                ) : (
                  <View style={[styles.swipePhoto, { backgroundColor: Colors.inkRaised }]} />
                )}
                <View style={styles.swipeProfileInfo}>
                  <Text style={styles.swipeName}>{activeProfile.firstName}</Text>
                  <Text style={styles.swipeMeta}>
                    {activeProfile.zone} · {activeProfile.popularityScore} {t("leaderboard.points")}
                  </Text>
                </View>
                <View style={styles.swipeActions}>
                  <TouchableOpacity
                    style={styles.passAction}
                    onPress={() => handleSwipe("pass")}
                    disabled={swiping}
                  >
                    <Feather name="x" size={20} color={Colors.bone} />
                    <Text style={styles.swipeActionText}>{t("leaderboard.pass")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.commentAction}
                    onPress={() => setCommentTarget(activeProfile)}
                    disabled={swiping}
                  >
                    <Feather name="message-circle" size={20} color={Colors.bone} />
                    <Text style={styles.swipeActionText}>{t("leaderboard.comment")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.likeAction}
                    onPress={() => handleSwipe("like")}
                    disabled={swiping}
                  >
                    <Feather name="heart" size={20} color="#fff" />
                    <Text style={styles.swipeActionText}>{t("leaderboard.like")}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.noProfiles}>
                <Text style={styles.noProfilesText}>{t("leaderboard.noMoreProfiles")}</Text>
              </View>
            )}
          </View>

          {spotlight.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.sectionLabel}>{t("leaderboard.spotlight")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                {spotlight.map((s) => (
                  <View key={s.id} style={{ alignItems: "center", gap: 4 }}>
                    <View style={styles.spotlightRing}>
                      {s.photoUrl ? (
                        <Image source={{ uri: s.photoUrl }} style={styles.spotlightAvatar} />
                      ) : (
                        <View style={[styles.spotlightAvatar, { backgroundColor: Colors.inkRaised }]} />
                      )}
                    </View>
                    <Text style={styles.spotlightName}>{s.firstName}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {podiumOrder.length > 0 && (
            <View style={styles.podiumRow}>
              {podiumOrder.map((p) => {
                const isFirst = p.rank === 1;
                const medal = p.rank === 1 ? "🥇" : p.rank === 2 ? "🥈" : "🥉";
                return (
                  <View key={p.id} style={[styles.podiumCard, isFirst && styles.podiumCardFirst]}>
                    <Text style={{ fontSize: 18 }}>{medal}</Text>
                    {p.photoUrl ? (
                      <Image
                        source={{ uri: p.photoUrl }}
                        style={isFirst ? styles.podiumAvatarFirst : styles.podiumAvatar}
                      />
                    ) : (
                      <View style={[isFirst ? styles.podiumAvatarFirst : styles.podiumAvatar, { backgroundColor: Colors.inkRaised }]} />
                    )}
                    <Text style={styles.podiumName} numberOfLines={1}>
                      {p.firstName}
                    </Text>
                    <Text style={styles.podiumPts}>
                      {p.popularityScore} {t("leaderboard.points")}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 4, width: "100%" }}>
                      <TouchableOpacity
                        style={styles.voteSmallBtn}
                        onPress={() => handleVote(p.id)}
                        disabled={votingId === p.id}
                      >
                        <Text style={styles.voteSmallText}>+1</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {rankings.map((r) => (
            <View key={r.id} style={styles.rankRow}>
              <Text style={styles.rankNum}>#{r.rank}</Text>
              {r.photoUrl ? (
                <Image source={{ uri: r.photoUrl }} style={styles.rankAvatar} />
              ) : (
                <View style={[styles.rankAvatar, { backgroundColor: Colors.inkRaised }]} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rankName} numberOfLines={1}>
                  {r.firstName}
                </Text>
                <Text style={styles.rankMeta}>
                  {r.zone} · {r.popularityScore} {t("leaderboard.points")}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.voteBtn}
                onPress={() => handleVote(r.id)}
                disabled={votingId === r.id}
              >
                <Text style={styles.voteBtnText}>{t("leaderboard.voteFree")}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}
      <Modal
        visible={Boolean(commentTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setCommentTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.commentModal}>
            <Text style={styles.commentTitle}>{t("leaderboard.comment")}</Text>
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              placeholder={t("leaderboard.commentPlaceholder")}
              placeholderTextColor={Colors.boneGhost}
              maxLength={200}
              multiline
              style={styles.commentInput}
            />
            <View style={styles.commentActions}>
              <TouchableOpacity onPress={() => setCommentTarget(null)} style={styles.commentCancel}>
                <Text style={styles.commentCancelText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={sendProfileComment}
                disabled={!commentText.trim() || commenting}
                style={styles.commentSend}
              >
                <Text style={styles.commentSendText}>{t("leaderboard.sendComment")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.night },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  title: { color: Colors.bone, fontSize: 19, fontFamily: "Inter_700Bold" },
  shareBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(63,185,80,0.15)",
    borderWidth: 1,
    borderColor: "rgba(63,185,80,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  spotlightBtn: {
    backgroundColor: Colors.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  spotlightBtnText: { color: "#0D1117", fontSize: 11, fontFamily: "Inter_700Bold" },
  zonesRow: { paddingHorizontal: 16, gap: 8, paddingBottom: 8 },
  zonePill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.ink,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  zonePillActive: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  zoneText: { color: Colors.boneDim, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  zoneTextActive: { color: "#0D1117" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  sectionLabel: { color: Colors.gold, fontSize: 11, fontFamily: "Inter_700Bold", textTransform: "uppercase" },
  swipeSection: { gap: 8 },
  swipeCard: {
    overflow: "hidden",
    borderRadius: 22,
    backgroundColor: Colors.ink,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  swipePhoto: { width: "100%", height: 360 },
  swipeProfileInfo: { paddingHorizontal: 16, paddingTop: 12, gap: 3 },
  swipeName: { color: Colors.bone, fontSize: 23, fontFamily: "Inter_700Bold" },
  swipeMeta: { color: Colors.boneDim, fontSize: 12 },
  swipeActions: { flexDirection: "row", justifyContent: "space-around", padding: 12, gap: 8 },
  passAction: { flex: 1, backgroundColor: Colors.inkRaised, borderRadius: 14, paddingVertical: 10, alignItems: "center", gap: 4 },
  commentAction: { flex: 1, backgroundColor: "#344054", borderRadius: 14, paddingVertical: 10, alignItems: "center", gap: 4 },
  likeAction: { flex: 1, backgroundColor: "#C9465D", borderRadius: 14, paddingVertical: 10, alignItems: "center", gap: 4 },
  swipeActionText: { color: Colors.bone, fontSize: 11, fontFamily: "Inter_600SemiBold" },
  noProfiles: { minHeight: 100, backgroundColor: Colors.ink, borderRadius: 16, justifyContent: "center", alignItems: "center" },
  noProfilesText: { color: Colors.boneDim, fontSize: 14 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", padding: 24 },
  commentModal: { backgroundColor: Colors.ink, padding: 18, borderRadius: 18, gap: 12 },
  commentTitle: { color: Colors.bone, fontSize: 18, fontFamily: "Inter_700Bold" },
  commentInput: { minHeight: 100, color: Colors.bone, backgroundColor: Colors.night, borderRadius: 12, padding: 12, textAlignVertical: "top" },
  commentActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  commentCancel: { padding: 10 },
  commentCancelText: { color: Colors.boneDim },
  commentSend: { backgroundColor: Colors.gold, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  commentSendText: { color: Colors.night, fontFamily: "Inter_700Bold" },
  spotlightRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    padding: 2,
    borderWidth: 2,
    borderColor: Colors.gold,
  },
  spotlightAvatar: { width: "100%", height: "100%", borderRadius: 27 },
  spotlightName: { color: Colors.bone, fontSize: 11, fontFamily: "Inter_600SemiBold" },
  podiumRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingTop: 8 },
  podiumCard: {
    flex: 1,
    backgroundColor: Colors.ink,
    borderRadius: 16,
    padding: 10,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  podiumCardFirst: { borderColor: Colors.gold, paddingVertical: 14 },
  podiumAvatar: { width: 48, height: 48, borderRadius: 24 },
  podiumAvatarFirst: { width: 62, height: 62, borderRadius: 31, borderWidth: 2, borderColor: Colors.gold },
  podiumName: { color: Colors.bone, fontSize: 12, fontFamily: "Inter_700Bold" },
  podiumPts: { color: Colors.gold, fontSize: 11, fontFamily: "Inter_600SemiBold" },
  voteSmallBtn: { flex: 1, backgroundColor: Colors.inkRaised, paddingVertical: 5, borderRadius: 8, alignItems: "center" },
  voteSmallText: { color: Colors.bone, fontSize: 10, fontFamily: "Inter_700Bold" },
  roseSmallBtn: {
    flex: 1,
    backgroundColor: "rgba(255,107,107,0.18)",
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: "center",
  },
  roseSmallText: { color: "#FF6B6B", fontSize: 10, fontFamily: "Inter_700Bold" },
  rankRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.ink,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  rankNum: { color: Colors.boneDim, fontSize: 12, fontFamily: "Inter_700Bold", width: 24 },
  rankAvatar: { width: 40, height: 40, borderRadius: 20 },
  rankName: { color: Colors.bone, fontSize: 14, fontFamily: "Inter_700Bold" },
  rankMeta: { color: Colors.boneDim, fontSize: 11 },
  voteBtn: { backgroundColor: Colors.inkRaised, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  voteBtnText: { color: Colors.bone, fontSize: 11, fontFamily: "Inter_700Bold" },
  roseBtn: {
    backgroundColor: "rgba(255,107,107,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,107,107,0.4)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  roseBtnText: { color: "#FF6B6B", fontSize: 11, fontFamily: "Inter_700Bold" },
});
