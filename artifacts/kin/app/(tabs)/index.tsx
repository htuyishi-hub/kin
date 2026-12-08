import { Feather } from "@expo/vector-icons";
import {
  useGetMatchQueue,
  useGetMe,
} from "@workspace/api-client-react";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KLogo } from "@/components/KLogo";
import { TeaserCandidate, TeaserSwipeDeck } from "@/components/TeaserSwipeDeck";
import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation, changeLanguage, getCurrentLanguage } from "@workspace/i18n";

type ReactionType = "campus" | "coffee" | "serious";

export default function DiscoverScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { t } = useTranslation();
  const [mainMenuOpen, setMainMenuOpen] = useState(false);
  const [currentLang, setCurrentLang] = useState(getCurrentLanguage());
  const [unreadActivityCount, setUnreadActivityCount] = useState(0);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [intentFilter, setIntentFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [interestFilter, setInterestFilter] = useState("");

  const apiBaseUrl =
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.VITE_API_URL ??
    (process.env.EXPO_PUBLIC_DOMAIN
      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
      : "https://kin-x81d.onrender.com");

  useEffect(() => {
    if (!token) {
      setUnreadActivityCount(0);
      return;
    }
    let active = true;
    const fetchUnreadCount = async () => {
      const response = await fetch(`${apiBaseUrl}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (active) setUnreadActivityCount(Number(data.unreadCount) || 0);
    };
    void fetchUnreadCount();
    const interval = setInterval(() => void fetchUnreadCount(), 30_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [apiBaseUrl, token]);

  const { data: myProfile, refetch: refetchMyProfile } = useGetMe();
  const {
    data: queue = [],
    isLoading,
    refetch,
  } = useGetMatchQueue(
    {
      intent: intentFilter || undefined,
      language: languageFilter || undefined,
      interest: interestFilter || undefined,
    },
    {
      query: {
        staleTime: 30_000,
        refetchOnMount: true,
      } as any,
    }
  );

  const [matchNotification, setMatchNotification] = useState<string | null>(null);
  const [swipesRemaining, setSwipesRemaining] = useState<number>(25);
  const [outOfSwipesVisible, setOutOfSwipesVisible] = useState(false);
  const [claimingBonus, setClaimingBonus] = useState(false);

  const [pendingLocation, setPendingLocation] = useState<{
    detectedNeighborhood: string;
    latitude: number;
    longitude: number;
    isTravelShift?: boolean;
  } | null>(null);
  const [locationUnsupported, setLocationUnsupported] = useState(false);

  const handleConfirmLocation = async () => {
    if (!token || !pendingLocation) return;
    const res = await fetch(`${apiBaseUrl}/api/me/location`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        latitude: pendingLocation.latitude,
        longitude: pendingLocation.longitude,
        confirm: true,
      }),
    });
    if (res.ok) {
      Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
      setPendingLocation(null);
    }
  };

  useEffect(() => {
    if (!token) return;
    fetch(`${apiBaseUrl}/api/swipes/status`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.remaining === "number") setSwipesRemaining(d.remaining);
      })
      .catch(() => {});

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        const res = await fetch(`${apiBaseUrl}/api/me/location`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        });
        if (res.status === 403) {
          setLocationUnsupported(true);
          return;
        }
        if (res.ok) {
          const d = await res.json();
          if (d.requiresConfirmation && d.detectedNeighborhood) {
            setPendingLocation({
              detectedNeighborhood: d.detectedNeighborhood,
              latitude: d.latitude,
              longitude: d.longitude,
              isTravelShift: Boolean(d.isTravelShift),
            });
          }
        }
      } catch {}
    })();
  }, [token]);

  const queueResponse = queue as any;
  const queueStatus = Array.isArray(queueResponse) ? null : queueResponse?.status ?? null;
  const queueItems = Array.isArray(queueResponse)
    ? queueResponse
    : Array.isArray(queueResponse?.matches)
      ? queueResponse.matches
      : [];
  const requiresSelfieVerification =
    Boolean(myProfile) && (myProfile as any).selfieStatus !== "verified";

  const candidates: TeaserCandidate[] = queueItems.map((item: any) => ({
    id: item.id,
    firstName: item.firstName ?? item.fullName?.split(" ")[0] ?? "Member",
    fullName: item.fullName,
    age: item.age ?? null,
    location: item.location ?? item.campusName ?? item.city ?? null,
    occupation: item.occupation ?? null,
    isUrStudent: Boolean(item.isUrStudent),
    isVerified: Boolean(item.isVerified),
    photos: item.photos?.length > 0 ? item.photos : item.primaryPhotoPath ? [item.primaryPhotoPath] : [],
    primaryPhotoPath: item.primaryPhotoPath ?? item.photos?.[0] ?? null,
    is_golden_bid: Boolean(item.is_golden_bid),
    incoming_reaction: item.incoming_reaction ?? null,
    intent_class: item.intent_class ?? item.primaryIntent,
    primaryIntent: item.primaryIntent ?? item.intent_class,
    trustScore: item.trustScore ?? 1,
    bio: item.bio ?? null,
    tags: item.tags ?? [],
    voiceIntroPath: item.voiceIntroPath ?? null,
    voiceIntroDurationMs: item.voiceIntroDurationMs ?? null,
    prompts: Array.isArray(item.prompts) ? item.prompts : [],
    badges: Array.isArray(item.badges) ? item.badges : [],
  }));

  const goldenBidsRemaining = (myProfile as any)?.goldenBidsRemaining ?? (myProfile as any)?.golden_bids_remaining ?? 3;
  const myIntentClass = (myProfile as any)?.intentClass ?? (myProfile as any)?.primaryIntent ?? "Serious";
  const myInviteCode = (myProfile as any)?.inviteCode ?? (myProfile as any)?.invite_code ?? "KINN";
  const isApproverActive = Boolean(
    myProfile?.idVerified ||
    (myProfile as any)?.is_verified ||
    (myProfile as any)?.isVerified ||
    (myProfile as any)?.accountStatus === "active"
  );
  const isCommunityVotingEnabled =
    process.env.EXPO_PUBLIC_COMMUNITY_VOTING_ENABLED === "true" ||
    Boolean((myProfile as any)?.communityVotingEnabled);

  // Swipe Right = Categorized Like & Golden Bid
  async function handleSwipeRight(
    candidate: TeaserCandidate,
    reaction: ReactionType,
    isGoldenBid: boolean
  ): Promise<boolean> {
    if (!token) return false;
    if (swipesRemaining <= 0) {
      setOutOfSwipesVisible(true);
      return false;
    }
    try {
      const res = await fetch(`${apiBaseUrl}/api/interests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toUserId: candidate.id,
          reactionType: reaction,
          isGoldenBid,
        }),
      });

      if (res.status === 429) {
        setSwipesRemaining(0);
        setOutOfSwipesVisible(true);
        return false;
      }
      if (!res.ok) return false;
      const data = await res.json();
      setSwipesRemaining((prev) => Math.max(0, prev - 1));
      if (isGoldenBid) void refetchMyProfile();
      if (data.matchCreated && data.matchId) {
        Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
        setMatchNotification(t("discover.matchAlert", { name: candidate.firstName }));
        setTimeout(() => {
          setMatchNotification(null);
          router.push(`/match/${data.matchId}`);
        }, 1800);
      }
      return data.recorded === true;
    } catch {
      return false;
    }
  }

  // Swipe Left = Hard Reject (Permanent)
  async function handleSwipeLeft(candidate: TeaserCandidate): Promise<boolean> {
    if (!token) return false;
    if (swipesRemaining <= 0) {
      setOutOfSwipesVisible(true);
      return false;
    }
    try {
      const res = await fetch(`${apiBaseUrl}/api/passes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetUserId: candidate.id,
          action: "hard_reject",
        }),
      });
      if (res.status === 429) {
        setSwipesRemaining(0);
        setOutOfSwipesVisible(true);
        return false;
      }
      if (!res.ok) return false;
      setSwipesRemaining((prev) => Math.max(0, prev - 1));
      return true;
    } catch {
      return false;
    }
  }

  // Swipe Down = Soft Pass (14-day temporary hide)
  async function handleSwipeDown(candidate: TeaserCandidate): Promise<boolean> {
    if (!token) return false;
    if (swipesRemaining <= 0) {
      setOutOfSwipesVisible(true);
      return false;
    }
    try {
      const res = await fetch(`${apiBaseUrl}/api/passes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetUserId: candidate.id,
          action: "soft_pass",
        }),
      });
      if (res.status === 429) {
        setSwipesRemaining(0);
        setOutOfSwipesVisible(true);
        return false;
      }
      if (!res.ok) return false;
      setSwipesRemaining((prev) => Math.max(0, prev - 1));
      return true;
    } catch {
      return false;
    }
  }

  async function handleRewind(candidate: TeaserCandidate): Promise<boolean> {
    if (!token) return false;
    try {
      const res = await fetch(`${apiBaseUrl}/api/swipes/rewind`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUserId: candidate.id }),
      });
      if (!res.ok) return false;
      const d = await res.json();
      if (typeof d.remaining === "number") setSwipesRemaining(d.remaining);
      return d.rewound === true;
    } catch {
      return false;
    }
  }

  async function handleClaimWhatsAppBonus() {
    const inviteLink = `https://kinn.ink/invite/${myInviteCode}`;
    const text = encodeURIComponent(t("discover.whatsappInviteText", { link: inviteLink }));
    Linking.openURL(`https://wa.me/?text=${text}`).catch(() => {});

    setClaimingBonus(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/swipes/whatsapp-bonus`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d.remaining === "number") setSwipesRemaining(d.remaining);
      }
      setOutOfSwipesVisible(false);
    } finally {
      setClaimingBonus(false);
    }
  }

  const paddingT = insets.top + 12;

  return (
    <View style={[styles.container, { backgroundColor: Colors.night, paddingTop: paddingT }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <KLogo size={24} color={Colors.trust} />
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            onPress={() => router.push("/group-dating" as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t("discover.doubleDate")}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 11, height: 38, borderRadius: 19, backgroundColor: Colors.trust }}
          >
            <Feather name="users" size={15} color={Colors.night} />
            <Text style={{ color: Colors.night, fontFamily: "Inter_700Bold", fontSize: 11 }}>{t("discover.doubleDate")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => setFiltersVisible(true)}
            activeOpacity={0.8}
            accessibilityLabel="Discovery filters"
            accessibilityRole="button"
          >
            <Feather name="sliders" size={18} color={intentFilter || languageFilter || interestFilter ? Colors.gold : Colors.bone} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => router.push("/(tabs)/admirers")}
            activeOpacity={0.8}
            accessibilityLabel={t("activity.title")}
            accessibilityRole="button"
          >
            <Feather name="bell" size={18} color={Colors.bone} />
            {unreadActivityCount > 0 && (
              <View style={styles.activityBadge}>
                <Text style={styles.activityBadgeText}>
                  {unreadActivityCount > 99 ? "99+" : unreadActivityCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => setMainMenuOpen(true)}
            activeOpacity={0.8}
            accessibilityLabel={t("chatMenu.menu")}
            accessibilityRole="button"
          >
            <Feather name="menu" size={18} color={Colors.bone} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.discoveryIntro}>
        <View>
          <Text style={styles.discoveryTitle}>{t("discover.tabTitle")}</Text>
          <Text style={styles.discoverySubtitle}>{t("discover.subtitle")}</Text>
        </View>
        <View style={styles.swipeCountPill}>
          <Feather name="zap" size={12} color={Colors.gold} />
          <Text style={styles.swipeCountText}>{t("discover.swipesLeft", { count: swipesRemaining })}</Text>
        </View>
      </View>

      {/* MATCH NOTIFICATION OVERLAY */}
      {matchNotification && (
        <View style={styles.matchToast}>
          <Feather name="heart" size={18} color={Colors.coral} />
          <Text style={styles.matchToastText}>{matchNotification}</Text>
        </View>
      )}

      {/* Main Content Area */}
      {requiresSelfieVerification || queueStatus === "selfie_verification_required" ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 32 }}>
          <Text style={{ color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 20, textAlign: "center" }}>
            {t("discover.selfieRequired")}
          </Text>
          <TouchableOpacity
            onPress={() => router.push("/(tabs)/profile")}
            style={{ backgroundColor: Colors.trust, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 999 }}
          >
            <Text style={{ color: Colors.night, fontFamily: "Inter_700Bold", fontSize: 14 }}>
              {t("discover.completeProfile")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.trust} size="large" />
          <Text style={styles.loadingText}>{t("discover.loading")}</Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {locationUnsupported && (
            <View
              style={{
                marginHorizontal: 16,
                marginBottom: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: "rgba(255,107,107,0.16)",
                borderWidth: 1,
                borderColor: "rgba(255,107,107,0.5)",
              }}
            >
              <Text style={{ color: "#FF6B6B", fontSize: 12, fontFamily: "Inter_700Bold" }}>
                🚫 {t("location.unsupported")}
              </Text>
            </View>
          )}
          {pendingLocation && !locationUnsupported && (
            <View
              style={{
                marginHorizontal: 16,
                marginBottom: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: Colors.ink,
                borderWidth: 1,
                borderColor: "rgba(56,189,248,0.4)",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text style={{ color: Colors.bone, fontSize: 12, fontFamily: "Inter_600SemiBold", flex: 1 }} numberOfLines={1}>
                📍 {pendingLocation.detectedNeighborhood}
              </Text>
              <TouchableOpacity
                onPress={handleConfirmLocation}
                style={{ backgroundColor: "#38BDF8", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
              >
                <Text style={{ color: "#0D1117", fontSize: 11, fontFamily: "Inter_700Bold" }}>
                  {pendingLocation.isTravelShift ? t("location.updateLocation") : t("location.confirmCta")}
                </Text>
              </TouchableOpacity>
              {pendingLocation.isTravelShift && (
                <TouchableOpacity
                  onPress={() => setPendingLocation(null)}
                  style={{ backgroundColor: Colors.inkRaised, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 }}
                >
                  <Text style={{ color: Colors.boneDim, fontSize: 11, fontFamily: "Inter_700Bold" }}>
                    {t("location.keepCurrent")}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          <TeaserSwipeDeck
            candidates={candidates}
            onSwipeRight={handleSwipeRight}
            onSwipeLeft={handleSwipeLeft}
            onSwipeDown={handleSwipeDown}
            onRewind={handleRewind}
            goldenBidsRemaining={goldenBidsRemaining}
            onRefresh={refetch}
          />
        </View>
      )}

      <Modal visible={filtersVisible} transparent animationType="slide" onRequestClose={() => setFiltersVisible(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: Colors.ink, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, gap: 18, maxHeight: "82%" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: Colors.bone, fontFamily: "Fraunces_700Bold", fontSize: 22 }}>Discovery filters</Text>
              <TouchableOpacity onPress={() => setFiltersVisible(false)}><Feather name="x" size={22} color={Colors.bone} /></TouchableOpacity>
            </View>
            <View style={{ gap: 9 }}>
              <Text style={{ color: Colors.boneDim, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>RELATIONSHIP INTENTION</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {[["","Any"],["marriage","Marriage"],["serious","Serious"],["casual","Casual"]].map(([value,label]) => (
                  <TouchableOpacity key={value || "any-intent"} onPress={() => setIntentFilter(value)} style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 99, backgroundColor: intentFilter === value ? Colors.trust : Colors.inkRaised }}>
                    <Text style={{ color: intentFilter === value ? Colors.night : Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={{ gap: 9 }}>
              <Text style={{ color: Colors.boneDim, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>SPOKEN LANGUAGE</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {[["","Any"],["Kinyarwanda","Kinyarwanda"],["English","English"],["French","French"],["Swahili","Swahili"]].map(([value,label]) => (
                  <TouchableOpacity key={value || "any-language"} onPress={() => setLanguageFilter(value)} style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 99, backgroundColor: languageFilter === value ? Colors.trust : Colors.inkRaised }}>
                    <Text style={{ color: languageFilter === value ? Colors.night : Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={{ gap: 9 }}>
              <Text style={{ color: Colors.boneDim, fontFamily: "Inter_600SemiBold", fontSize: 12 }}>SHARED INTEREST</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {["faith","family","career","education","business","travel","music","football","humor","kindness","honesty","nature","cooking","reading","art","fitness","technology","culture"].map((value) => (
                  <TouchableOpacity key={value} onPress={() => setInterestFilter(interestFilter === value ? "" : value)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: interestFilter === value ? Colors.trust : Colors.inkRaised }}>
                    <Text style={{ color: interestFilter === value ? Colors.night : Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 11 }}>{value[0]?.toUpperCase()}{value.slice(1)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity onPress={() => { setIntentFilter(""); setLanguageFilter(""); setInterestFilter(""); }} style={{ flex: 1, padding: 14, borderRadius: 14, backgroundColor: Colors.inkRaised, alignItems: "center" }}>
                <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold" }}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setFiltersVisible(false); void refetch(); }} style={{ flex: 1, padding: 14, borderRadius: 14, backgroundColor: Colors.trust, alignItems: "center" }}>
                <Text style={{ color: Colors.night, fontFamily: "Inter_700Bold" }}>Show matches</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* OUT OF SWIPES MODAL */}
      <Modal
        visible={outOfSwipesVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setOutOfSwipesVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "center", alignItems: "center", padding: 24 }}>
          <View style={{ width: "100%", maxWidth: 360, backgroundColor: "#161B22", borderRadius: 24, padding: 24, alignItems: "center", gap: 16, borderWidth: 1, borderColor: "#21262D" }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(37,99,235,0.2)", alignItems: "center", justifyContent: "center" }}>
              <Feather name="zap" size={28} color="#38BDF8" />
            </View>
            <Text style={{ fontFamily: "Fraunces_700Bold", fontSize: 22, color: Colors.bone, textAlign: "center" }}>
              {t("discover.outOfSwipesTitle")}
            </Text>
            <TouchableOpacity
              onPress={handleClaimWhatsAppBonus}
              disabled={claimingBonus}
              style={{ width: "100%", backgroundColor: "#25D366", paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
              activeOpacity={0.85}
            >
              <Feather name="share-2" size={18} color="#0D1117" />
              <Text style={{ fontFamily: "Inter_700Bold", fontSize: 14, color: "#0D1117", flexShrink: 1, textAlign: "center" }}>
                {t("discover.inviteWhatsAppButton")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setOutOfSwipesVisible(false)}>
              <Text style={{ color: Colors.boneDim, fontSize: 13 }}>{t("chat.cancel")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* MASTER HAMBURGER DRAWER */}
      <Modal
        visible={mainMenuOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setMainMenuOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setMainMenuOpen(false)}
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: "#161B22",
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: Math.max(insets.bottom + 16, 28),
              borderTopWidth: 1,
              borderColor: "#21262D",
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <Text style={{ fontFamily: "Fraunces_700Bold", fontSize: 18, color: Colors.bone }}>
                {t("chatMenu.menu")}
              </Text>
              <TouchableOpacity onPress={() => setMainMenuOpen(false)} style={{ padding: 4 }}>
                <Feather name="x" size={20} color={Colors.boneDim} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => {
                setMainMenuOpen(false);
                router.push("/rush" as any);
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised }}
            >
              <Feather name="zap" size={18} color="#FF6B6B" />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("rush.title")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMainMenuOpen(false);
                router.push("/(tabs)/serious");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised }}
            >
              <Feather name="heart" size={18} color={Colors.gold} />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("marriage.title")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMainMenuOpen(false);
                router.push("/(tabs)/profile");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised }}
            >
              <Feather name="user" size={18} color={Colors.gold} />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("profile.tabTitle")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMainMenuOpen(false);
                router.push("/(tabs)/profile");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised }}
            >
              <Feather name="shield" size={18} color={Colors.gold} />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("contacts.title")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMainMenuOpen(false);
                router.push("/crush" as any);
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised }}
            >
              <Feather name="heart" size={18} color="#FF6B6B" />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("crush.title")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setMainMenuOpen(false);
                router.push("/(tabs)/profile");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised }}
            >
              <Feather name="globe" size={18} color="#38BDF8" />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("passport.title")}
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: Colors.inkRaised, marginTop: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Feather name="sliders" size={16} color={Colors.boneDim} />
                <Text style={{ color: Colors.bone, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
                  {t("profile.language")}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {(["en", "rw"] as const).map((lang) => (
                  <TouchableOpacity
                    key={lang}
                    onPress={() => {
                      changeLanguage(lang);
                      setCurrentLang(lang);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: currentLang === lang ? Colors.gold : "transparent",
                      borderWidth: 1,
                      borderColor: currentLang === lang ? Colors.gold : Colors.divider,
                    }}
                  >
                    <Text style={{ color: currentLang === lang ? "#0D1117" : Colors.boneDim, fontSize: 11, fontFamily: "Inter_700Bold" }}>
                      {lang.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  intentPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.inkRaised,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.divider,
  },
  intentPillLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.boneDim,
  },
  intentPillValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    color: Colors.bone,
  },
  moderationBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.inkRaised,
    borderColor: Colors.goldDim,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  moderationBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: Colors.gold,
  },
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.inkRaised,
    justifyContent: "center",
    alignItems: "center",
  },
  activityBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 3,
    borderRadius: 9,
    backgroundColor: "#FF6B6B",
    alignItems: "center",
    justifyContent: "center",
  },
  activityBadgeText: { color: "#0D1117", fontSize: 9, fontFamily: "Inter_700Bold" },
  matchToast: {
    position: "absolute",
    top: 70,
    alignSelf: "center",
    zIndex: 100,
    backgroundColor: Colors.obsidianNavy,
    borderColor: Colors.coral,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
    shadowColor: Colors.coral,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 10,
  },
  matchToastText: {
    fontFamily: "Fraunces_700Bold",
    fontSize: 15,
    color: Colors.bone,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.boneDim,
  },
  discoveryIntro: {
    paddingHorizontal: 20,
    paddingTop: 2,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  discoveryTitle: {
    color: Colors.bone,
    fontFamily: "Fraunces_700Bold",
    fontSize: 23,
    letterSpacing: -0.3,
  },
  discoverySubtitle: {
    color: Colors.boneDim,
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    marginTop: 2,
  },
  swipeCountPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.inkRaised,
    borderWidth: 1,
    borderColor: Colors.goldDim,
  },
  swipeCountText: {
    color: Colors.gold,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
  },
  segmentContainer: {
    flexDirection: "row",
    backgroundColor: Colors.inkRaised,
    borderRadius: 14,
    marginHorizontal: 20,
    marginVertical: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: Colors.divider,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
  },
  segmentBtnActive: {
    backgroundColor: Colors.night,
    borderWidth: 1,
    borderColor: Colors.goldDim,
  },
  segmentBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.boneDim,
  },
  segmentBtnTextActive: {
    color: Colors.gold,
    fontWeight: "700",
  },
});
