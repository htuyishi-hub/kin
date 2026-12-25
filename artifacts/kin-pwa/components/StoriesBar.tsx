import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { VideoView, useVideoPlayer } from "expo-video";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Linking,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "@workspace/i18n";

import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";

interface StoryItem {
  id: string;
  mediaUrl: string;
  mediaType?: "image" | "video";
  caption: string | null;
  locationName: string | null;
  viewsCount?: number;
  createdAt: string;
}

interface StoryGroup {
  userId: string;
  isOwn?: boolean;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  facultyFlair: string | null;
  stories: StoryItem[];
}

interface StoryViewerItem {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  campus: string | null;
  isVerified: boolean;
  viewedAt: string;
}

interface HighlightAlbum {
  category: string;
  coverUrl: string | null;
  items: StoryItem[];
}

const HIGHLIGHT_CATEGORIES = ["☕ Cafes", "🌊 Trips", "🎓 Campus", "👗 Style"];

function StoryVideo({ uri, paused, onFinish, onProgress }: { uri: string; paused: boolean; onFinish: () => void; onProgress: (progress: number) => void }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.timeUpdateEventInterval = 0.2;
    instance.play();
  });

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);

  useEffect(() => {
    const finishedSubscription = player.addListener("playToEnd", onFinish);
    const progressSubscription = player.addListener("timeUpdate", (event) => {
      const duration = player.duration;
      if (duration > 0) onProgress(Math.max(0, Math.min(1, event.currentTime / duration)));
    });
    return () => {
      finishedSubscription.remove();
      progressSubscription.remove();
    };
  }, [player, onFinish, onProgress]);

  return <VideoView player={player} style={{ width: "100%", height: "100%" }} nativeControls={false} contentFit="cover" />;
}

export function StoriesBar() {
  const { token } = useAuth();
  const { t } = useTranslation();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [highlights, setHighlights] = useState<HighlightAlbum[]>([]);
  const [activeGroup, setActiveGroup] = useState<StoryGroup | null>(null);
  const [storyIdx, setStoryIdx] = useState(0);
  const [storyPaused, setStoryPaused] = useState(false);
  const storyProgress = useRef(new Animated.Value(0)).current;
  const storyProgressValue = useRef(0);
  const [replyText, setReplyText] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [locationName, setLocationName] = useState("");
  const [posting, setPosting] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerItem[]>([]);

  const apiBaseUrl =
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.VITE_API_URL ??
    (process.env.EXPO_PUBLIC_DOMAIN
      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
      : "https://kin-x81d.onrender.com");

  const fetchStories = useCallback(async () => {
    if (!token) return;
    try {
      const [sRes, hRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/stories`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBaseUrl}/api/stories/highlights`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (sRes.ok) {
        const d = await sRes.json();
        if (Array.isArray(d)) setGroups(d);
      }
      if (hRes.ok) {
        const hd = await hRes.json();
        if (Array.isArray(hd?.albums)) setHighlights(hd.albums);
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    fetchStories();
  }, [fetchStories]);

  const currentStory = activeGroup?.stories[storyIdx];

  const handleStoryVideoProgress = useCallback((progress: number) => {
    storyProgressValue.current = progress;
    storyProgress.setValue(progress);
  }, [storyProgress]);

  const advanceStory = useCallback(() => {
    if (!activeGroup) return;
    if (storyIdx + 1 < activeGroup.stories.length) {
      setStoryIdx((index) => index + 1);
    } else {
      setActiveGroup(null);
      setStoryIdx(0);
      setStoryPaused(false);
    }
  }, [activeGroup, storyIdx]);

  // Reset the progress only when the story changes, not when it pauses/resumes.
  useEffect(() => {
    storyProgressValue.current = 0;
    storyProgress.setValue(0);
  }, [currentStory?.id, storyProgress]);

  useEffect(() => {
    const listenerId = storyProgress.addListener(({ value }) => { storyProgressValue.current = value; });
    return () => storyProgress.removeListener(listenerId);
  }, [storyProgress]);

  // Images advance on a five-second timer. Videos advance when playback actually ends.
  useEffect(() => {
    if (!activeGroup || !currentStory || currentStory.mediaType === "video" || viewersOpen || storyPaused) return;
    const duration = Math.max(50, 5000 * (1 - storyProgressValue.current));
    const animation = Animated.timing(storyProgress, {
      toValue: 1,
      duration,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (finished) advanceStory();
    });
    return () => animation.stop();
  }, [activeGroup?.userId, currentStory?.id, currentStory?.mediaType, viewersOpen, storyPaused, advanceStory, storyProgress]);

  useEffect(() => {
    if (!token || !currentStory || activeGroup?.isOwn) return;
    fetch(`${apiBaseUrl}/api/stories/${currentStory.id}/view`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }, [token, currentStory?.id, activeGroup?.isOwn]);

  async function handleOpenViewers() {
    if (!token || !currentStory) return;
    setViewersOpen(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/stories/${currentStory.id}/viewers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setViewers(Array.isArray(d?.viewers) ? d.viewers : []);
      }
    } catch {}
  }

  async function handlePinHighlight(category: string) {
    if (!token || !currentStory) return;
    await fetch(`${apiBaseUrl}/api/stories/${currentStory.id}/highlight`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ category }),
    }).catch(() => {});
    Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
    fetchStories();
  }

  async function handleChooseStoryMedia() {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t("stories.chooseMedia"), t("stories.mediaPermission"));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        quality: 0.8,
        videoMaxDuration: 30,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const mimeType = (asset.mimeType || (asset.type === "video" ? "video/mp4" : "image/jpeg")).toLowerCase();
        if (!["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "video/webm"].includes(mimeType)) {
          throw new Error(t("stories.unsupportedMedia"));
        }
        if (asset.duration && asset.duration > 30_000) throw new Error(t("stories.videoDurationLimit"));
        let size = asset.fileSize ?? asset.file?.size;
        if (typeof size !== "number" && Platform.OS !== "web") {
          const info = await FileSystem.getInfoAsync(asset.uri);
          if (info.exists && typeof info.size === "number") size = info.size;
        }
        if (typeof size === "number" && (size <= 0 || size > 6 * 1024 * 1024)) throw new Error(t("stories.mediaSizeLimit"));
        setSelectedMedia(asset);
      }
    } catch (error) {
      Alert.alert(t("stories.chooseMedia"), error instanceof Error ? error.message : t("errors.generic"));
    }
  }

  async function uploadStoryMedia(asset: ImagePicker.ImagePickerAsset): Promise<string> {
    if (!token) throw new Error("Authentication required.");
    const mimeType = (asset.mimeType || (asset.type === "video" ? "video/mp4" : "image/jpeg")).toLowerCase();
    const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    const prepare = await fetch(apiBaseUrl + "/api/stories/upload-url", {
      method: "POST",
      headers,
      body: JSON.stringify({ mimeType }),
    });
    const uploadInfo = await prepare.json().catch(() => ({}));
    if (!prepare.ok || !uploadInfo.uploadUrl || !uploadInfo.path) throw new Error(uploadInfo.message || "Could not prepare story upload.");

    if (Platform.OS === "web") {
      const file = asset.file ?? await fetch(asset.uri).then((response) => {
        if (!response.ok) throw new Error("Could not read the selected media.");
        return response.blob();
      });
      if (!file || file.size <= 0 || file.size > 6 * 1024 * 1024) throw new Error(t("stories.mediaSizeLimit"));
      const uploaded = await fetch(uploadInfo.uploadUrl, { method: "PUT", headers: { "Content-Type": mimeType }, body: file });
      if (!uploaded.ok) throw new Error("Story upload failed. Please try again.");
    } else {
      const uploaded = await FileSystem.uploadAsync(uploadInfo.uploadUrl, asset.uri, {
        httpMethod: "PUT",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { "Content-Type": mimeType },
      });
      if (uploaded.status < 200 || uploaded.status >= 300) throw new Error(uploaded.body || "Story upload failed.");
    }
    return uploadInfo.path as string;
  }

  async function handlePostStory() {
    if (!token || posting) return;
    setPosting(true);
    try {
      const mediaUrl = selectedMedia ? await uploadStoryMedia(selectedMedia) : undefined;
      const res = await fetch(apiBaseUrl + "/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ mediaUrl, caption: caption.trim(), locationName: locationName.trim() }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || result.code || "Could not post story.");
      Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
      setAddOpen(false);
      setCaption("");
      setLocationName("");
      setSelectedMedia(null);
      await fetchStories();
    } catch (error) {
      Alert.alert(t("stories.addStory"), error instanceof Error ? error.message : t("errors.generic"));
    } finally {
      setPosting(false);
    }
  }

  async function handleReply() {
    if (!token || !activeGroup || !currentStory) return;
    const response = await fetch(`${apiBaseUrl}/api/stories/${currentStory.id}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messageText: replyText.trim(), giftType: "none" }),
    });
    if (!response.ok) return;
    const data = await response.json();
    if (data.ussdDialerUrl) {
      await Linking.openURL(data.ussdDialerUrl);
      Alert.alert(t("payments.pendingReview"));
      return;
    }
    setReplyText("");
    setActiveGroup(null);
  }

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 8, gap: 12 }}
        style={{ flexGrow: 0 }}
      >
        <TouchableOpacity
          onPress={() => setAddOpen(true)}
          style={{ alignItems: "center", gap: 4 }}
          activeOpacity={0.85}
        >
          <View
            style={{
              width: 50,
              height: 50,
              borderRadius: 25,
              backgroundColor: Colors.inkRaised,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: Colors.gold,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Feather name="plus" size={20} color={Colors.gold} />
          </View>
          <Text style={{ color: Colors.boneDim, fontSize: 10, fontFamily: "Inter_600SemiBold" }}>
            {t("stories.addStory")}
          </Text>
        </TouchableOpacity>

        {groups.map((g) => (
          <TouchableOpacity
            key={g.userId}
            onPress={() => {
              setActiveGroup(g);
              setStoryIdx(0);
              setViewersOpen(false);
            }}
            style={{ alignItems: "center", gap: 4 }}
            activeOpacity={0.85}
          >
            <View
              style={{
                width: 50,
                height: 50,
                borderRadius: 25,
                padding: 2,
                borderWidth: 2,
                borderColor: "#3FB950",
              }}
            >
              {g.avatarUrl ? (
                <Image source={{ uri: g.avatarUrl }} style={{ width: "100%", height: "100%", borderRadius: 23 }} />
              ) : (
                <View style={{ width: "100%", height: "100%", borderRadius: 23, backgroundColor: Colors.inkRaised }} />
              )}
            </View>
            <Text style={{ color: Colors.bone, fontSize: 10, fontFamily: "Inter_600SemiBold", maxWidth: 54 }} numberOfLines={1}>
              {g.displayName}
            </Text>
          </TouchableOpacity>
        ))}

        {highlights.map((alb) => (
          <TouchableOpacity
            key={alb.category}
            onPress={() => {
              setActiveGroup({
                userId: "highlight",
                isOwn: true,
                displayName: alb.category,
                avatarUrl: alb.coverUrl,
                isVerified: true,
                facultyFlair: null,
                stories: alb.items,
              });
              setStoryIdx(0);
              setViewersOpen(false);
            }}
            style={{ alignItems: "center", gap: 4 }}
            activeOpacity={0.85}
          >
            <View
              style={{
                width: 50,
                height: 50,
                borderRadius: 25,
                padding: 2,
                borderWidth: 1.5,
                borderColor: Colors.gold,
              }}
            >
              {alb.coverUrl ? (
                <Image source={{ uri: alb.coverUrl }} style={{ width: "100%", height: "100%", borderRadius: 23 }} />
              ) : (
                <View style={{ width: "100%", height: "100%", borderRadius: 23, backgroundColor: Colors.inkRaised }} />
              )}
            </View>
            <Text style={{ color: Colors.gold, fontSize: 10, fontFamily: "Inter_600SemiBold", maxWidth: 56 }} numberOfLines={1}>
              {alb.category}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", padding: 24 }}>
          <View style={{ backgroundColor: "#161B22", borderRadius: 20, padding: 20, gap: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: Colors.bone, fontSize: 16, fontFamily: "Inter_700Bold" }}>{t("stories.addStory")}</Text>
              <TouchableOpacity onPress={() => setAddOpen(false)}>
                <Feather name="x" size={20} color={Colors.boneDim} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={handleChooseStoryMedia} disabled={posting} style={{ backgroundColor: Colors.ink, borderRadius: 10, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Feather name="image" size={17} color={Colors.gold} />
              <Text style={{ color: Colors.bone, fontSize: 13 }}>{selectedMedia ? (selectedMedia.fileName || t("stories.mediaSelected")) : t("stories.chooseMedia")}</Text>
            </TouchableOpacity>
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder={t("stories.captionPlaceholder")}
              placeholderTextColor={Colors.boneGhost}
              style={{ backgroundColor: Colors.ink, color: Colors.bone, borderRadius: 10, padding: 10, fontSize: 13 }}
            />
            <TextInput
              value={locationName}
              onChangeText={setLocationName}
              placeholder={t("stories.locationOptional")}
              placeholderTextColor={Colors.boneGhost}
              style={{ backgroundColor: Colors.ink, color: Colors.bone, borderRadius: 10, padding: 10, fontSize: 13 }}
            />
            <TouchableOpacity
              onPress={handlePostStory}
              disabled={posting}
              style={{ backgroundColor: Colors.gold, paddingVertical: 12, borderRadius: 999, alignItems: "center" }}
            >
              {posting ? (
                <ActivityIndicator size="small" color="#0D1117" />
              ) : (
                <Text style={{ color: "#0D1117", fontSize: 13, fontFamily: "Inter_700Bold" }}>{t("stories.postCta")}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(activeGroup && currentStory)} animationType="slide" onRequestClose={() => { setActiveGroup(null); setStoryIdx(0); setStoryPaused(false); }}>
        {activeGroup && currentStory && (
          <View style={{ flex: 1, backgroundColor: "#000", paddingTop: 48, paddingBottom: 24, paddingHorizontal: 16, justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", gap: 4, marginBottom: 10 }}>
              {activeGroup.stories.map((story, index) => (
                <View key={story.id} style={{ flex: 1, height: 3, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.28)" }}>
                  {index < storyIdx && <View style={{ flex: 1, backgroundColor: "#FFFFFF" }} />}
                  {index === storyIdx && (
                    <Animated.View
                      style={{
                        height: "100%",
                        backgroundColor: "#FFFFFF",
                        width: storyProgress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
                      }}
                    />
                  )}
                </View>
              ))}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ color: "#FFF", fontSize: 16, fontFamily: "Inter_700Bold" }}>{activeGroup.displayName}</Text>
                {!!currentStory.locationName && (
                  <Text style={{ color: "#CBD5E1", fontSize: 12 }}>📍 {currentStory.locationName}</Text>
                )}
              </View>
              <TouchableOpacity onPress={() => setActiveGroup(null)}>
                <Feather name="x" size={24} color="#FFF" />
              </TouchableOpacity>
            </View>

            <View style={{ flex: 1, marginVertical: 12, borderRadius: 16, overflow: "hidden", justifyContent: "center" }}>
              {currentStory.mediaType === "video" ? <StoryVideo uri={currentStory.mediaUrl} paused={storyPaused || viewersOpen} onFinish={advanceStory} onProgress={handleStoryVideoProgress} /> : <Image source={{ uri: currentStory.mediaUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />}
              {!!currentStory.caption && (
                <View pointerEvents="none" style={{ position: "absolute", bottom: 16, left: 16, right: 16, backgroundColor: "rgba(0,0,0,0.65)", padding: 10, borderRadius: 12 }}>
                  <Text style={{ color: "#FFF", textAlign: "center", fontSize: 14 }}>{currentStory.caption}</Text>
                </View>
              )}
              <TouchableOpacity
                accessibilityLabel="Previous story"
                onPress={() => setStoryIdx((index) => Math.max(0, index - 1))}
                style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "28%" }}
              />
              <TouchableOpacity
                accessibilityLabel={storyIdx + 1 < activeGroup.stories.length ? "Next story" : "Close stories"}
                onPress={() => {
                  if (storyIdx + 1 < activeGroup.stories.length) setStoryIdx((index) => index + 1);
                  else { setActiveGroup(null); setStoryIdx(0); setStoryPaused(false); }
                }}
                style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: "28%" }}
              />
              <TouchableOpacity
                accessibilityLabel={storyPaused ? "Resume story" : "Pause story"}
                onLongPress={() => setStoryPaused(true)}
                onPressOut={() => setStoryPaused(false)}
                delayLongPress={250}
                style={{ position: "absolute", alignSelf: "center", top: "46%", width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.18)" }}
              />
            </View>

            {activeGroup.isOwn ? (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <TouchableOpacity
                    onPress={handleOpenViewers}
                    style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#161B22", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 }}
                  >
                    <Feather name="eye" size={15} color="#38BDF8" />
                    <Text style={{ color: "#FFF", fontSize: 12, fontFamily: "Inter_700Bold" }}>
                      {currentStory.viewsCount ?? 0}
                    </Text>
                  </TouchableOpacity>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {HIGHLIGHT_CATEGORIES.map((cat) => (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => handlePinHighlight(cat)}
                        style={{ backgroundColor: "#1A1A2E", borderWidth: 1, borderColor: "rgba(201,168,76,0.45)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 }}
                      >
                        <Text style={{ color: Colors.gold, fontSize: 11, fontFamily: "Inter_700Bold" }}>{cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <TextInput
                  value={replyText}
                  onChangeText={setReplyText}
                  placeholder={t("stories.replyPlaceholder")}
                  placeholderTextColor={Colors.boneGhost}
                  style={{ flex: 1, backgroundColor: Colors.ink, color: Colors.bone, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, fontSize: 13 }}
                />
                <TouchableOpacity
                  onPress={() => handleReply()}
                  style={{ backgroundColor: Colors.trust, width: 40, height: 40, borderRadius: 20, justifyContent: "center", alignItems: "center" }}
                >
                  <Feather name="send" size={16} color="#FFF" />
                </TouchableOpacity>
              </View>
            )}

            {viewersOpen && (
              <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#161B22", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "55%" }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <Text style={{ color: "#FFF", fontSize: 15, fontFamily: "Inter_700Bold" }}>👁️ {viewers.length}</Text>
                  <TouchableOpacity onPress={() => setViewersOpen(false)}>
                    <Feather name="x" size={20} color={Colors.boneDim} />
                  </TouchableOpacity>
                </View>
                <ScrollView contentContainerStyle={{ gap: 10 }}>
                  {viewers.map((v) => (
                    <View key={v.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      {v.avatarUrl ? (
                        <Image source={{ uri: v.avatarUrl }} style={{ width: 36, height: 36, borderRadius: 18 }} />
                      ) : (
                        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.inkRaised }} />
                      )}
                      <View>
                        <Text style={{ color: "#FFF", fontSize: 13, fontFamily: "Inter_700Bold" }}>{v.displayName}</Text>
                        {!!v.campus && <Text style={{ color: Colors.boneDim, fontSize: 11 }}>🎓 {v.campus}</Text>}
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        )}
      </Modal>
    </>
  );
}
