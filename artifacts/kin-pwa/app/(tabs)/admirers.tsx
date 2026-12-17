import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  FlatList,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";

import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useGetPendingRequests, useAcceptTalkRequest, useDeclineTalkRequest } from "@workspace/api-client-react";
import { PendingRequestCard, type PendingRequestItem } from "@/components/PendingRequestCard";

type AdmirerItem = {
  id: string;
  displayName: string | null;
  age: number | null;
  photoUrl: string | null;
  primaryIntent: string;
  occupation: string | null;
  campus: string;
  isVerified: boolean;
  isGoldenBid?: boolean;
  introduction?: string | null;
};

type PostActivityItem = {
  id: string;
  type: "like" | "comment";
  actorName: string;
  text?: string;
};

type SentProposal = {
  id: string;
  firstName: string;
  photoUrl: string | null;
  status: "unseen" | "seen" | "rejected" | "not_recently_active" | "matched";
  matchId: string | null;
};

export default function AdmirersScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { t } = useTranslation();

  const [admirers, setAdmirers] = useState<AdmirerItem[]>([]);
  const [count, setCount] = useState(0);
  const [isUnblurred, setIsUnblurred] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unblurring, setUnblurring] = useState(false);
  const [matchingId, setMatchingId] = useState<string | null>(null);
  const [followUpTarget, setFollowUpTarget] = useState<SentProposal | null>(null);
  const [followUpMessage, setFollowUpMessage] = useState("");
  const [sendingFollowUp, setSendingFollowUp] = useState(false);

  const [searchCount, setSearchCount] = useState(0);
  const [searchesUnmasked, setSearchesUnmasked] = useState(false);
  const [searchers, setSearchers] = useState<{ id: string; firstName: string; campus: string }[]>([]);
  const [revealingSearches, setRevealingSearches] = useState(false);
  const [photoCompliments, setPhotoCompliments] = useState<{ id: string; senderId?: string; senderFirstName: string; commentText: string; giftType?: string }[]>([]);
  const [postNotifications, setPostNotifications] = useState<PostActivityItem[]>([]);
  const [sentProposals, setSentProposals] = useState<SentProposal[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activityFilter, setActivityFilter] = useState<"requests" | "all" | "likes" | "golden" | "compliments" | "searches" | "posts">("requests");

  const {
    data: pendingRequests = [],
    refetch: refetchRequests,
    isLoading: isLoadingRequests,
  } = useGetPendingRequests({
    query: {
      enabled: Boolean(token),
      staleTime: 30_000,
      refetchOnMount: true,
    } as any,
  });
  const { mutate: acceptRequest, isPending: isAcceptingRequest } = useAcceptTalkRequest();
  const { mutate: declineRequest, isPending: isDecliningRequest } = useDeclineTalkRequest();

  const currentPendingRequest =
    Array.isArray(pendingRequests) && pendingRequests.length > 0
      ? (pendingRequests[0] as PendingRequestItem)
      : null;

  const visibleAdmirers = activityFilter === "golden" ? admirers.filter((item) => item.isGoldenBid) : admirers;

  const handleAcceptRequest = (requestId: string) => {
    acceptRequest({ requestId }, {
      onSuccess: (data: any) => {
        void refetchRequests();
        if (data?.matchId) router.push(`/match/${data.matchId}`);
      },
    });
  };

  const handleDeclineRequest = (requestId: string) => {
    declineRequest({ requestId }, { onSuccess: () => void refetchRequests() });
  };

  const apiBaseUrl =
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.VITE_API_URL ??
    (process.env.EXPO_PUBLIC_DOMAIN
      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
      : "https://kin-x81d.onrender.com");

  const fetchAdmirers = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const [likesRes, searchRes, complimentsRes, postNotificationsRes, proposalsRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/likes/received`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiBaseUrl}/api/notifications/searches`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiBaseUrl}/api/photos/compliments`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiBaseUrl}/api/posts/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiBaseUrl}/api/interests/sent`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (likesRes.ok) {
        const data = await likesRes.json();
        setAdmirers(Array.isArray(data.admirers) ? data.admirers : []);
        setCount(data.count ?? 0);
        setIsUnblurred(Boolean(data.isUnblurred));
      }
      if (searchRes.ok) {
        const sData = await searchRes.json();
        setSearchCount(sData.count ?? 0);
        setSearchesUnmasked(Boolean(sData.isUnmasked));
        setSearchers(Array.isArray(sData.searchers) ? sData.searchers : []);
      }
      if (complimentsRes.ok) {
        const cData = await complimentsRes.json();
        if (Array.isArray(cData)) setPhotoCompliments(cData);
      }
      if (postNotificationsRes.ok) {
        const data = await postNotificationsRes.json();
        setPostNotifications(Array.isArray(data) ? data : []);
      }
      if (proposalsRes.ok) {
        const data = await proposalsRes.json();
        setSentProposals(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchAdmirers();
  }, [fetchAdmirers]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/api/notifications/unread-count`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data = await response.json();
          if (active) setUnreadCount(Number(data.unreadCount) || 0);
        }
        await fetch(`${apiBaseUrl}/api/notifications/read`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (active) setUnreadCount(0);
      } catch {
        if (active) setUnreadCount(0);
      }
    })();
    return () => {
      active = false;
    };
  }, [apiBaseUrl, token]);

  async function handleRevealSearches() {
    if (!token) return;
    setRevealingSearches(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/notifications/searches/reveal`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ussdDialerUrl) {
          await Linking.openURL(data.ussdDialerUrl);
          Alert.alert(t("payments.pendingReview"));
          return;
        }
        Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
        setSearchesUnmasked(true);
        setSearchers(Array.isArray(data.searchers) ? data.searchers : []);
        if (typeof data.count === "number") setSearchCount(data.count);
      }
    } finally {
      setRevealingSearches(false);
    }
  }

  async function handleUnblur() {
    if (!token) return;
    setUnblurring(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/likes/unblur`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const payment = await res.json();
        if (payment.ussdDialerUrl) {
          await Linking.openURL(payment.ussdDialerUrl);
          Alert.alert(t("payments.pendingReview"));
        }
      } else {
        Alert.alert(t("errors.generic"));
      }
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setUnblurring(false);
    }
  }

  async function handleSendFollowUp() {
    if (!token || !followUpTarget || followUpMessage.trim().length < 2) return;
    setSendingFollowUp(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/requests/follow-up`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ toUserId: followUpTarget.id, message: followUpMessage.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const messages: Record<string, string> = {
          REQUEST_ALREADY_PENDING: "Your earlier request is still waiting for a response.",
          ALREADY_MATCHED: "You are already connected with this person.",
          REQUEST_DAILY_LIMIT: "You have reached today's request limit. Try again tomorrow.",
          LIKE_REQUIRED: "You can send a follow-up to people you have liked.",
        };
        Alert.alert("Request not sent", messages[data.code] ?? data.message ?? "Please try again.");
        return;
      }
      Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
      setFollowUpTarget(null);
      setFollowUpMessage("");
      Alert.alert("Request sent", `Your message was sent to ${followUpTarget.firstName}.`);
      await Promise.all([fetchAdmirers(), refetchRequests()]);
    } catch {
      Alert.alert("Connection error", "We couldn't send your request. Please try again.");
    } finally {
      setSendingFollowUp(false);
    }
  }

  async function handleInstantMatch(admirerId: string) {
    if (!token) return;
    setMatchingId(admirerId);
    try {
      const res = await fetch(`${apiBaseUrl}/api/likes/instant-match`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ admirerId }),
      });
      if (res.ok) {
        const data = await res.json();
        Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
        await fetchAdmirers();
        if (data.matchId) {
          router.push(`/match/${data.matchId}`);
        }
      }
    } finally {
      setMatchingId(null);
    }
  }

  function getIntentLabel(intent: string) {
    const v = intent.toLowerCase();
    if (v.includes("marriage")) return t("intent.marriage");
    if (v.includes("casual")) return t("intent.casual");
    return t("intent.serious");
  }

  function getProposalStatusLabel(status: SentProposal["status"]) {
    const labels: Record<SentProposal["status"], string> = {
      unseen: t("activity.proposalUnseen"),
      seen: t("activity.proposalSeen"),
      rejected: t("activity.proposalRejected"),
      not_recently_active: t("activity.proposalInactive"),
      matched: t("activity.proposalMatched"),
    };
    return labels[status];
  }

  return (
    <View style={[styles.container, { backgroundColor: Colors.night, paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Feather name="bell" size={20} color={Colors.gold} />
          <Text style={styles.title}>{t("activity.likes")}</Text>
          {unreadCount > 0 && (
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
            </View>
          )}
        </View>
        {isUnblurred && (
          <View style={styles.unblurredPill}>
            <Text style={styles.unblurredText}>{t("admirers.unblurredBadge")}</Text>
          </View>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sectionNavigation} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 10 }}>
        {(
          [
            { key: "requests", label: t("discover.requestsTab") },
            { key: "all", label: t("activity.all") },
            { key: "likes", label: t("activity.likes") },
            { key: "golden", label: t("discover.goldenBid") },
            { key: "compliments", label: t("activity.compliments") },
            { key: "searches", label: t("activity.searches") },
            { key: "posts", label: t("activity.posts") },
          ] as const
        ).map((pill) => {
          const active = activityFilter === pill.key;
          return (
            <TouchableOpacity
              key={pill.key}
              onPress={() => setActivityFilter(pill.key)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 0,
                backgroundColor: "transparent",
                borderBottomWidth: active ? 2 : 2,
                borderColor: active ? Colors.gold : "transparent",
              }}
            >
              <Text style={{ color: active ? Colors.gold : Colors.boneDim, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
                {pill.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {activityFilter === "requests" && (
        <View style={styles.fullPageContent}>
          {isLoadingRequests ? (
            <View style={styles.center}>
              <ActivityIndicator color={Colors.gold} size="large" />
            </View>
          ) : currentPendingRequest ? (
            <PendingRequestCard
              request={currentPendingRequest}
              onAccept={handleAcceptRequest}
              onDecline={handleDeclineRequest}
              isAccepting={isAcceptingRequest}
              isDeclining={isDecliningRequest}
            />
          ) : (
            <View style={styles.center}>
              <Feather name="inbox" size={42} color={Colors.boneGhost} />
              <Text style={styles.emptyTitle}>{t("requests.emptyTitle")}</Text>
              <Text style={{ color: Colors.boneDim, textAlign: "center", fontSize: 13 }}>
                New people who want to connect will appear here.
              </Text>
            </View>
          )}
        </View>
      )}

      {activityFilter === "all" && (
        <TouchableOpacity
          onPress={() => router.push("/crush" as any)}
          activeOpacity={0.85}
          style={{
            marginHorizontal: 16,
            marginBottom: 8,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "rgba(255,107,107,0.14)",
            borderWidth: 1,
            borderColor: "rgba(255,107,107,0.4)",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ color: Colors.bone, fontSize: 13, fontFamily: "Inter_700Bold" }}>
            {t("crush.title")}
          </Text>
          <Feather name="chevron-right" size={16} color="#FF6B6B" />
        </TouchableOpacity>
      )}

      {(activityFilter === "all" || activityFilter === "searches") && searchCount > 0 && (
        <View style={styles.searchBanner}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              <Feather name="search" size={16} color={Colors.gold} />
              <Text style={styles.searchBannerTitle}>{t("search.searchedYouCount", { count: searchCount })}</Text>
            </View>
            {!searchesUnmasked && (
              <TouchableOpacity
                style={styles.revealBtn}
                onPress={handleRevealSearches}
                disabled={revealingSearches}
                activeOpacity={0.85}
              >
                {revealingSearches ? (
                  <ActivityIndicator size="small" color="#0D1117" />
                ) : (
                  <Text style={styles.revealBtnText}>{t("search.revealCta")}</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
          {searchesUnmasked && searchers.length > 0 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
              {searchers.map((s) => (
                <View key={s.id} style={styles.searcherChip}>
                  <Text style={styles.searcherChipText}>
                    {s.firstName} · {s.campus}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {(activityFilter === "all" || activityFilter === "compliments") && photoCompliments.length > 0 && (
        <View style={{ marginHorizontal: 16, marginBottom: 8, gap: 6 }}>
          {photoCompliments.map((c) => {
            const isDrink = c.giftType === "coffee" || c.giftType === "cocktail";
            return (
              <View
                key={c.id}
                style={{
                  backgroundColor: "rgba(201,168,76,0.12)",
                  borderWidth: 1,
                  borderColor: "rgba(201,168,76,0.45)",
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: Colors.gold, fontSize: 12, fontFamily: "Inter_700Bold" }}>
                    {isDrink ? (c.giftType === "cocktail" ? "🍸" : "☕") : "💬"} {c.senderFirstName}
                  </Text>
                  <Text style={{ color: Colors.bone, fontSize: 12, fontStyle: "italic" }} numberOfLines={1}>
                    "{c.commentText}"
                  </Text>
                </View>
                {c.senderId && (
                  <TouchableOpacity
                    onPress={() => handleInstantMatch(c.senderId!)}
                    style={{ backgroundColor: "#3FB950", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 }}
                  >
                    <Text style={{ color: "#0D1117", fontSize: 11, fontFamily: "Inter_700Bold" }}>
                      {t("activity.matchReply")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      )}

      {(activityFilter === "all" || activityFilter === "posts") && postNotifications.length > 0 && (
        <View style={{ marginHorizontal: 16, marginBottom: 8, gap: 6 }}>
          {postNotifications.map((item) => (
            <View
              key={item.id}
              style={{
                backgroundColor: Colors.ink,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.08)",
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              <Feather
                name={item.type === "like" ? "heart" : "message-circle"}
                size={16}
                color={item.type === "like" ? Colors.coral : Colors.gold}
              />
              <Text style={{ color: Colors.bone, fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 }}>
                {item.type === "like"
                  ? t("activity.postLike", { name: item.actorName })
                  : t("activity.postComment", { name: item.actorName, comment: item.text ?? "" })}
              </Text>
            </View>
          ))}
        </View>
      )}

      {(activityFilter === "all" || activityFilter === "likes") && sentProposals.length > 0 && (
        <View style={{ marginHorizontal: 16, marginBottom: 8, gap: 6 }}>
          <Text style={{ color: Colors.gold, fontSize: 12, fontFamily: "Inter_700Bold" }}>
            {t("activity.sentProposals")}
          </Text>
          {sentProposals.map((proposal) => (
            <View
              key={proposal.id}
              style={{
                backgroundColor: Colors.ink,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.08)",
                borderRadius: 12,
                padding: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              }}
            >
              {proposal.photoUrl ? (
                <Image source={{ uri: proposal.photoUrl }} style={{ width: 38, height: 38, borderRadius: 19 }} />
              ) : (
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.inkRaised }} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: Colors.bone, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>{proposal.firstName}</Text>
                <Text style={{ color: proposal.status === "rejected" ? Colors.coral : Colors.boneDim, fontSize: 11, marginTop: 3 }}>
                  {getProposalStatusLabel(proposal.status)}
                </Text>
              </View>
              {proposal.matchId ? (
                <TouchableOpacity onPress={() => router.push(`/match/${proposal.matchId}`)} style={{ backgroundColor: Colors.trust, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 }}>
                  <Text style={{ color: Colors.bone, fontSize: 11, fontFamily: "Inter_700Bold" }}>Open chat</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={() => { setFollowUpTarget(proposal); setFollowUpMessage(""); }}
                  style={{ backgroundColor: "rgba(201,168,76,0.14)", borderWidth: 1, borderColor: Colors.goldDim, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 5 }}
                >
                  <Feather name="message-circle" size={13} color={Colors.gold} />
                  <Text style={{ color: Colors.gold, fontSize: 11, fontFamily: "Inter_700Bold" }}>Send again</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      )}

      {activityFilter === "compliments" && photoCompliments.length === 0 && !loading && (
        <View style={styles.fullPageContent}>
          <View style={styles.center}>
            <Feather name="message-circle" size={40} color={Colors.boneGhost} />
            <Text style={styles.emptyTitle}>No compliments yet</Text>
            <Text style={styles.emptyDescription}>Comments and gifts people send on your photos will appear here.</Text>
          </View>
        </View>
      )}
      {activityFilter === "posts" && postNotifications.length === 0 && !loading && (
        <View style={styles.fullPageContent}>
          <View style={styles.center}>
            <Feather name="image" size={40} color={Colors.boneGhost} />
            <Text style={styles.emptyTitle}>No post activity yet</Text>
            <Text style={styles.emptyDescription}>Likes and comments on your posts will appear here.</Text>
          </View>
        </View>
      )}
      {activityFilter === "searches" && searchCount === 0 && !loading && (
        <View style={styles.fullPageContent}>
          <View style={styles.center}>
            <Feather name="search" size={40} color={Colors.boneGhost} />
            <Text style={styles.emptyTitle}>No searches yet</Text>
            <Text style={styles.emptyDescription}>When people find your profile through search, activity will appear here.</Text>
          </View>
        </View>
      )}

      {(activityFilter === "all" || activityFilter === "likes" || activityFilter === "golden") && (loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.trust} size="large" />
        </View>
      ) : visibleAdmirers.length === 0 ? (
        <View style={styles.center}>
          <Feather name="heart" size={44} color={Colors.boneGhost} />
          <Text style={styles.emptyTitle}>{t("admirers.emptyTitle")}</Text>
        </View>
      ) : (
        <FlatList
          data={visibleAdmirers}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 12 }}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.imageWrap}>
                {item.photoUrl ? (
                  <Image
                    source={{ uri: item.photoUrl }}
                    style={styles.cardImage}
                    blurRadius={isUnblurred ? 0 : 28}
                  />
                ) : (
                  <View style={[styles.cardImage, styles.placeholder]}>
                    <Feather name="user" size={32} color={Colors.boneGhost} />
                  </View>
                )}
                {!isUnblurred && (
                  <View style={styles.lockOverlay}>
                    <View style={styles.lockCircle}>
                      <Feather name="lock" size={16} color={Colors.gold} />
                    </View>
                  </View>
                )}
                {item.isGoldenBid && (
                  <View style={styles.goldenBidBadge}>
                    <Feather name="star" size={11} color="#17120A" />
                    <Text style={styles.goldenBidBadgeText}>{t("discover.goldenBid")}</Text>
                  </View>
                )}
                <View style={styles.intentChip}>
                  <Text style={styles.intentText}>{getIntentLabel(item.primaryIntent)}</Text>
                </View>
              </View>

              <View style={styles.cardBody}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={styles.nameText} numberOfLines={1}>
                    {isUnblurred
                      ? `${item.displayName || t("admirers.secretAdmirer")}${item.age ? `, ${item.age}` : ""}`
                      : t("admirers.secretAdmirer")}
                  </Text>
                  {item.isVerified && <Feather name="check-circle" size={12} color="#38BDF8" />}
                </View>
                <Text style={styles.campusText} numberOfLines={1}>
                  {item.campus}
                </Text>
                {item.introduction ? <Text style={styles.introductionText} numberOfLines={3}>{item.introduction}</Text> : null}
                {isUnblurred && (
                  <TouchableOpacity
                    style={styles.matchBtn}
                    onPress={() => handleInstantMatch(item.id)}
                    disabled={matchingId === item.id}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.matchBtnText}>
                      {matchingId === item.id ? "..." : t("admirers.matchInstantly")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        />
      ))}

      {!isUnblurred && admirers.length > 0 && (
        <View style={[styles.ctaBar, { bottom: 16 }]}>
          <Text style={styles.momoText}>{t("admirers.momoPay")}</Text>
          <TouchableOpacity
            style={styles.unblurBtn}
            onPress={handleUnblur}
            disabled={unblurring}
            activeOpacity={0.85}
          >
            <Text style={styles.unblurBtnText}>
              {unblurring ? "..." : t("admirers.unblurCta")}
            </Text>
          </TouchableOpacity>
        </View>
      )}
      <Modal visible={Boolean(followUpTarget)} transparent animationType="fade" onRequestClose={() => !sendingFollowUp && setFollowUpTarget(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "center", padding: 20 }}>
          <View style={{ backgroundColor: Colors.ink, borderRadius: 18, borderWidth: 1, borderColor: Colors.goldDim, padding: 18 }}>
            <Text style={{ color: Colors.gold, fontSize: 17, fontFamily: "Inter_700Bold" }}>Send another request</Text>
            <Text style={{ color: Colors.boneDim, fontSize: 13, lineHeight: 19, marginTop: 7 }}>
              Add a thoughtful message to {followUpTarget?.firstName}. They will see it with your request in Likes.
            </Text>
            <TextInput value={followUpMessage} onChangeText={setFollowUpMessage} placeholder="Write a short, respectful message..." placeholderTextColor={Colors.boneGhost} multiline maxLength={500} editable={!sendingFollowUp} textAlignVertical="top"
              style={{ minHeight: 112, marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: Colors.divider, color: Colors.bone, backgroundColor: Colors.night, fontSize: 14 }} />
            <Text style={{ color: Colors.boneDim, textAlign: "right", fontSize: 11, marginTop: 5 }}>{followUpMessage.length}/500</Text>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
              <TouchableOpacity onPress={() => setFollowUpTarget(null)} disabled={sendingFollowUp} style={{ flex: 1, padding: 12, borderRadius: 11, alignItems: "center", backgroundColor: Colors.inkRaised }}>
                <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSendFollowUp} disabled={sendingFollowUp || followUpMessage.trim().length < 2} style={{ flex: 1, padding: 12, borderRadius: 11, alignItems: "center", backgroundColor: Colors.gold, opacity: sendingFollowUp || followUpMessage.trim().length < 2 ? 0.55 : 1 }}>
                {sendingFollowUp ? <ActivityIndicator color={Colors.night} /> : <Text style={{ color: Colors.night, fontFamily: "Inter_700Bold" }}>Send request</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, width: "100%" },
  sectionNavigation: { flexGrow: 0, flexShrink: 0 },
  fullPageContent: { flex: 1, minHeight: 0, paddingBottom: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#21262D",
  },
  title: { fontFamily: "Fraunces_700Bold", fontSize: 22, color: Colors.bone },
  countBadge: {
    backgroundColor: "rgba(255,107,107,0.2)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countText: { color: "#FF6B6B", fontSize: 12, fontFamily: "Inter_700Bold" },
  unblurredPill: {
    backgroundColor: "rgba(63,185,80,0.15)",
    borderColor: "rgba(63,185,80,0.4)",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  unblurredText: { color: "#3FB950", fontSize: 11, fontFamily: "Inter_700Bold" },
  center: { flex: 1, minHeight: 220, justifyContent: "center", alignItems: "center", gap: 10, paddingHorizontal: 24 },
  emptyTitle: { color: Colors.boneDim, fontSize: 15, fontFamily: "Inter_600SemiBold" },
  emptyDescription: { color: Colors.boneDim, fontSize: 13, lineHeight: 19, textAlign: "center", maxWidth: 340 },
  card: {
    flex: 1,
    backgroundColor: "#1A1A2E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#21262D",
    overflow: "hidden",
  },
  imageWrap: { height: 170, width: "100%", backgroundColor: "#242438", position: "relative" },
  cardImage: { width: "100%", height: "100%" },
  placeholder: { justifyContent: "center", alignItems: "center" },
  lockOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
  },
  lockCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(13,17,23,0.85)",
    borderWidth: 1,
    borderColor: Colors.gold,
    justifyContent: "center",
    alignItems: "center",
  },
  goldenBidBadge: {
    position: "absolute",
    top: 9,
    right: 9,
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.gold,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "#FFE7A0",
  },
  goldenBidBadgeText: {
    color: "#17120A",
    fontSize: 10,
    fontFamily: "Inter_700Bold",
  },
  intentChip: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "rgba(13,17,23,0.8)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  intentText: { color: Colors.bone, fontSize: 9, fontFamily: "Inter_600SemiBold" },
  cardBody: { padding: 10, gap: 4 },
  nameText: { color: Colors.bone, fontSize: 13, fontFamily: "Inter_700Bold", flexShrink: 1 },
  campusText: { color: Colors.boneDim, fontSize: 11 },
  introductionText: { color: Colors.bone, fontSize: 11, lineHeight: 15, marginTop: 4 },
  matchBtn: {
    marginTop: 6,
    backgroundColor: "#3FB950",
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: "center",
  },
  matchBtnText: { color: "#0D1117", fontSize: 12, fontFamily: "Inter_700Bold" },
  ctaBar: {
    position: "absolute",
    left: 16,
    right: 16,
    backgroundColor: "#161B22",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(201,168,76,0.5)",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  momoText: { color: Colors.gold, fontSize: 12, fontFamily: "Inter_700Bold" },
  unblurBtn: {
    backgroundColor: Colors.gold,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  unblurBtnText: { color: "#0D1117", fontSize: 12, fontFamily: "Inter_700Bold" },
  searchBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#161B22",
    borderWidth: 1,
    borderColor: "rgba(201,168,76,0.4)",
  },
  searchBannerTitle: { color: Colors.bone, fontSize: 13, fontFamily: "Inter_600SemiBold", flexShrink: 1 },
  revealBtn: {
    backgroundColor: Colors.gold,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  revealBtnText: { color: "#0D1117", fontSize: 11, fontFamily: "Inter_700Bold" },
  searcherChip: {
    backgroundColor: Colors.inkRaised,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  searcherChipText: { color: Colors.bone, fontSize: 11, fontFamily: "Inter_500Medium" },
});
