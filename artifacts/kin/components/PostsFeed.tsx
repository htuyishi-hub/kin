import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Platform,
  Dimensions,
  ViewToken,
} from "react-native";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import * as ScreenCapture from "expo-screen-capture";
import { useTranslation } from "@workspace/i18n";
import { Colors } from "../constants/colors";
import { useAuth } from "../contexts/AuthContext";
import { getSupabaseClient } from "../lib/supabase";

export type PostItem = {
  id: string;
  authorId: string;
  firstName: string;
  age?: number | null;
  location?: string | null;
  isVerified: boolean;
  text: string;
  photoUrls: string[];
  videoUrl?: string | null;
  mediaType?: "photos" | "video";
  createdAt: string;
  isLiked: boolean;
  isOwn: boolean;
  likeCount?: number | null;
};

const { width: SCREEN_WIDTH } = Dimensions.get("window");

function PostVideoPlayer({ uri, onPress, isActive, height }: { uri: string; onPress: () => void; isActive: boolean; height?: number }) {
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    if (isActive) player.play();
    else player.pause();
  }, [isActive, player]);

  return (
    <View style={{ width: "100%", height: height ?? Math.min(SCREEN_WIDTH * 1.18, 620), minHeight: 280, backgroundColor: "#050505" }}>
      <TouchableOpacity activeOpacity={1} onPress={onPress} style={{ width: "100%", height: "100%" }}>
        <VideoView
          player={player}
          style={{ width: "100%", height: "100%" }}
          nativeControls={false}
          contentFit="cover"
        />
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={muted ? "Unmute video" : "Mute video"}
        onPress={() => setMuted((value) => !value)}
        style={{ position: "absolute", right: 12, bottom: 12, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)" }}
      >
        <Feather name={muted ? "volume-x" : "volume-2"} size={18} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );
}

function SelectedVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  return (
    <VideoView
      player={player}
      style={{ width: 180, height: 180, borderRadius: 10, backgroundColor: "#050505" }}
      nativeControls
      contentFit="cover"
    />
  );
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, "").replace(/=+$/, "");
  const output = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let accumulator = 0;
  let bits = 0;
  let offset = 0;
  for (let index = 0; index < clean.length; index++) {
    const value = alphabet.indexOf(clean[index]);
    if (value < 0) continue;
    accumulator = (accumulator << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output[offset++] = (accumulator >> bits) & 0xff;
      accumulator &= (1 << bits) - 1;
    }
  }
  return output.slice(0, offset).buffer;
}


function formatRelativeTime(isoDateStr: string): string {
  const d = new Date(isoDateStr);
  const now = Date.now();
  const diffSec = Math.floor((now - d.getTime()) / 1000);
  if (diffSec < 60) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d`;
}

function PostPhotoCarousel({ urls, height }: { urls: string[]; height?: number }) {
  const [activeIndex, setActiveIndex] = useState(0);
  if (!urls.length) return null;
  return (
    <View style={styles.photoCarousel}>
      <ScrollView
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          const next = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
          setActiveIndex(Math.max(0, Math.min(urls.length - 1, next)));
        }}
      >
        {urls.map((url, index) => (
          <Image
            key={`${url}-${index}`}
            source={{ uri: url }}
            style={[styles.carouselPhoto, height ? { height } : null]}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ))}
      </ScrollView>
      {urls.length > 1 && (
        <View style={styles.photoDots}>
          {urls.map((_, index) => (
            <View key={index} style={[styles.photoDot, index === activeIndex && styles.photoDotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

export function PostsFeed({
  apiBaseUrl,
  token,
  userId,
}: {
  apiBaseUrl: string;
  token: string | null;
  userId: string | null;
}) {
  const { t } = useTranslation();

  // Enable screenshot blocking on mobile
  if (Platform.OS !== "web") {
    ScreenCapture.usePreventScreenCapture();
  }

  const [posts, setPosts] = useState<PostItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedViewportHeight, setFeedViewportHeight] = useState(0);
  const [activeVideoPostId, setActiveVideoPostId] = useState<string | null>(null);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const visibleVideo = viewableItems.find((entry) => entry.isViewable && (entry.item as PostItem)?.videoUrl);
    const nextId = visibleVideo ? (visibleVideo.item as PostItem).id : null;
    setActiveVideoPostId((current) => current === nextId ? current : nextId);
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 70 }).current;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [commentPost, setCommentPost] = useState<PostItem | null>(null);
  const [comments, setComments] = useState<{ id: string; firstName: string; text: string }[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [expandedCaptionId, setExpandedCaptionId] = useState<string | null>(null);
  const [proposalPost, setProposalPost] = useState<PostItem | null>(null);
  const [proposalActionPostId, setProposalActionPostId] = useState<string | null>(null);
  const [proposalDraft, setProposalDraft] = useState("");
  const [sendingProposal, setSendingProposal] = useState(false);
  const pendingPhotoTap = useRef<{ timer: ReturnType<typeof setTimeout> | null; postId: string | null }>({ timer: null, postId: null });

  // Context Menu State
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [isReporting, setIsReporting] = useState(false);

  // Fetch feed
  const fetchFeed = useCallback(
    async (cursor?: string | null, isRefresh = false) => {
      if (!token) return;
      try {
        if (isRefresh) setIsRefreshing(true);
        else if (!cursor) setIsLoading(true);

        const url = new URL(`${apiBaseUrl}/api/posts`);
        url.searchParams.set("limit", "10");
        if (cursor) url.searchParams.set("cursor", cursor);

        const res = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.ok) {
          const data = await res.json();
          if (isRefresh || !cursor) {
            setPosts(data.posts ?? []);
          } else {
            setPosts((prev) => [...prev, ...(data.posts ?? [])]);
          }
          setNextCursor(data.nextCursor ?? null);
        }
      } catch {
        // non-fatal
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [apiBaseUrl, token]
  );

  React.useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // Toggle Like
  const handleToggleLike = async (postId: string) => {
    if (!token) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Optimistic UI update
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const newLiked = !p.isLiked;
        let newLikeCount = p.likeCount;
        if (p.isOwn && p.likeCount !== null && p.likeCount !== undefined) {
          newLikeCount = newLiked ? p.likeCount + 1 : Math.max(0, p.likeCount - 1);
        }
        return {
          ...p,
          isLiked: newLiked,
          likeCount: newLikeCount,
        };
      })
    );

    try {
      const res = await fetch(`${apiBaseUrl}/api/posts/${postId}/like`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 429) {
        Alert.alert(t("errors.likeRateLimit"));
        fetchFeed(null, true);
      }
    } catch {
      fetchFeed(null, true);
    }
  };

  const openComments = async (post: PostItem) => {
    if (!token) return;
    setCommentPost(post);
    setComments([]);
    setCommentDraft("");
    setCommentsLoading(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/posts/${post.id}/comments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("COMMENTS_LOAD_FAILED");
      setComments(await response.json());
    } catch {
      Alert.alert(t("errors.generic"));
      setCommentPost(null);
    } finally {
      setCommentsLoading(false);
    }
  };

  const handleSendComment = async () => {
    if (!token || !commentPost || !commentDraft.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/posts/${commentPost.id}/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: commentDraft.trim() }),
      });
      if (!response.ok) throw new Error("COMMENT_SEND_FAILED");
      const comment = await response.json();
      setComments((previous) => [...previous, comment]);
      setCommentDraft("");
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setSendingComment(false);
    }
  };

  // A single tap likes after a short gesture window; a double tap on the same post reveals the proposal action.
  const handlePostPhotoTap = (post: PostItem) => {
    const pending = pendingPhotoTap.current;
    if (pending.timer && pending.postId === post.id) {
      clearTimeout(pending.timer);
      pendingPhotoTap.current = { timer: null, postId: null };
      if (!post.isOwn) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setProposalActionPostId(post.id);
      }
      return;
    }
    if (pending.timer) {
      clearTimeout(pending.timer);
      if (pending.postId) void handleToggleLike(pending.postId);
    }
    const timer = setTimeout(() => {
      pendingPhotoTap.current = { timer: null, postId: null };
      void handleToggleLike(post.id);
    }, 260);
    pendingPhotoTap.current = { timer, postId: post.id };
  };

  useEffect(() => () => {
    if (pendingPhotoTap.current.timer) clearTimeout(pendingPhotoTap.current.timer);
  }, []);

  const handleSendProposal = async () => {
    if (!token || !proposalPost || !proposalDraft.trim() || sendingProposal) return;
    setSendingProposal(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/interests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toUserId: proposalPost.authorId,
          reactionType: "serious",
          introduction: proposalDraft.trim(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = result.message || (result.code === "SWIPE_DAILY_LIMIT"
          ? "You've reached today's introduction limit."
          : "We couldn't send your proposal. Please try again.");
        throw new Error(message);
      }
      setProposalPost(null);
      setProposalDraft("");
      Alert.alert(
        result.matchCreated ? "It's a match!" : "Proposal sent",
        result.matchCreated
          ? "You both expressed interest. Your match is ready."
          : "Your introduction has been sent. If they respond with interest, you'll match."
      );
    } catch (error) {
      Alert.alert("Proposal", error instanceof Error ? error.message : "We couldn't send your proposal.");
    } finally {
      setSendingProposal(false);
    }
  };

  // Hide Author
  const handleHideAuthor = async (post: PostItem) => {
    if (!token) return;
    try {
      await fetch(`${apiBaseUrl}/api/posts/${post.id}/hide-author`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      // Remove all posts by this author locally
      setPosts((prev) => prev.filter((p) => p.authorId !== post.authorId));
      setIsActionModalOpen(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      // non-fatal
    }
  };

  // Delete Post
  const handleDeletePost = async (post: PostItem) => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBaseUrl}/api/posts/${post.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        setIsActionModalOpen(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch {
      // non-fatal
    }
  };

  // Report Post
  const handleReportPost = async () => {
    if (!token || !selectedPost || !reportReason) return;
    setIsReporting(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/posts/${selectedPost.id}/report`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: reportReason }),
      });
      if (!res.ok) throw new Error("REPORT_SUBMISSION_FAILED");
      setIsReportModalOpen(false);
      setIsActionModalOpen(false);
      setReportReason("");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t("posts.reported"));
    } catch {
      Alert.alert(t("chat.reportFailed"));
    } finally {
      setIsReporting(false);
    }
  };

  // Render Post Card
  const renderItem = ({ item }: { item: PostItem }) => {
    const hasPhotos = item.photoUrls && item.photoUrls.length > 0;
    const hasVideo = Boolean(item.videoUrl);

    return (
      <View style={[styles.card, styles.immersiveCard, feedViewportHeight > 0 ? { height: feedViewportHeight } : null]}>
        {/* Header */}
        <View style={styles.cardHeader}>
          <View style={styles.authorRow}>
            <View style={styles.authorInfo}>
              <View style={styles.authorNameRow}>
                <Text style={styles.authorName}>
                  {item.firstName}
                  {item.age ? `, ${item.age}` : ""}
                </Text>
                {item.isVerified && (
                  <Feather name="check-circle" size={13} color={Colors.trust} style={styles.verifiedIcon} />
                )}
              </View>
              {item.location && <Text style={styles.authorLocation}>{item.location}</Text>}
            </View>
          </View>

          <View style={styles.headerRight}>
            <Text style={styles.timeText}>{formatRelativeTime(item.createdAt)}</Text>
            <TouchableOpacity
              onPress={() => {
                setSelectedPost(item);
                setIsActionModalOpen(true);
              }}
              style={styles.moreBtn}
            >
              <Feather name="more-horizontal" size={18} color={Colors.boneDim} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Captions stay compact until the reader asks to expand them. */}
        {!!item.text && (
          <TouchableOpacity
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={expandedCaptionId === item.id ? "Collapse caption" : "Read full caption"}
            onPress={() => setExpandedCaptionId((current) => current === item.id ? null : item.id)}
          >
            <Text style={styles.postText} numberOfLines={expandedCaptionId === item.id ? undefined : 2}>
              {item.text}
            </Text>
            {item.text.length > 100 && (
              <Text style={styles.captionMore}>
                {expandedCaptionId === item.id ? "Show less" : "Read more"}
              </Text>
            )}
          </TouchableOpacity>
        )}

        {/* Swipeable full-width media carousel with discreet pagination dots. */}
        {(hasPhotos || hasVideo) && (
          <View style={styles.mediaInteractionLayer}>
            {hasVideo
              ? <PostVideoPlayer uri={item.videoUrl!} onPress={() => handlePostPhotoTap(item)} isActive={activeVideoPostId === item.id} height={feedViewportHeight > 0 ? Math.max(180, feedViewportHeight - 150) : undefined} />
              : (
                <TouchableOpacity activeOpacity={1} onPress={() => handlePostPhotoTap(item)}>
                  <PostPhotoCarousel urls={item.photoUrls} height={feedViewportHeight > 0 ? Math.max(180, feedViewportHeight - 150) : undefined} />
                </TouchableOpacity>
              )}
            <View style={styles.sideActions}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open comments" style={styles.sideActionButton} onPress={() => openComments(item)}>
                <Feather name="message-circle" size={23} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            {proposalActionPostId === item.id && !item.isOwn && (
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.proposeMatchButton}
                onPress={() => {
                  setProposalPost(item);
                  setProposalDraft("");
                  setProposalActionPostId(null);
                }}
              >
                <Feather name="heart" size={16} color={Colors.night} />
                <Text style={styles.proposeMatchText}>Propose a Match</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Footer Actions: Private Likes */}
        <View style={styles.cardFooter}>
          <TouchableOpacity
            style={styles.likeBtn}
            onPress={() => handleToggleLike(item.id)}
            activeOpacity={0.7}
          >
            <Feather
              name="heart"
              size={18}
              color={item.isLiked ? Colors.coral : Colors.boneDim}
              style={item.isLiked ? styles.heartFilled : undefined}
            />
            {/* Viewers never see any count; author sees count ONLY when > 0 */}
            {item.isOwn && typeof item.likeCount === "number" && item.likeCount > 0 && (
              <Text style={styles.likeCount}>{item.likeCount}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.likeBtn}
            onPress={() => openComments(item)}
            activeOpacity={0.7}
          >
            <Feather name="message-circle" size={18} color={Colors.boneDim} />
            <Text style={styles.likeCount}>{t("posts.comments")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Top Action Bar */}
      <View style={styles.topBar}>
        <Text style={styles.feedTitle}>{t("posts.title")}</Text>
        <TouchableOpacity
          style={styles.createBtn}
          onPress={() => setIsCreateModalOpen(true)}
          activeOpacity={0.8}
        >
          <Feather name="plus" size={16} color={Colors.night} />
          <Text style={styles.createBtnText}>{t("posts.createPost")}</Text>
        </TouchableOpacity>
      </View>

      {/* Feed List */}
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.trust} size="large" />
        </View>
      ) : posts.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>{t("posts.noPosts")}</Text>
          <TouchableOpacity
            style={[styles.createBtn, { marginTop: 16 }]}
            onPress={() => setIsCreateModalOpen(true)}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={16} color={Colors.night} />
            <Text style={styles.createBtnText}>{t("posts.createPost")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          contentContainerStyle={styles.listContent}
          pagingEnabled={feedViewportHeight > 0}
          snapToAlignment="start"
          decelerationRate="fast"
          onLayout={(event) => setFeedViewportHeight(event.nativeEvent.layout.height)}
          getItemLayout={(_, index) => ({ length: feedViewportHeight, offset: feedViewportHeight * index, index })}
          refreshing={isRefreshing}
          onRefresh={() => fetchFeed(null, true)}
          onEndReached={() => {
            if (nextCursor) fetchFeed(nextCursor);
          }}
          onEndReachedThreshold={0.4}
        />
      )}

      {/* Romantic introduction composer — a double-tap only opens this flow; it never sends automatically. */}
      <Modal
        visible={proposalPost !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setProposalPost(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.commentsSheet}>
            <View style={styles.commentsHeader}>
              <Text style={styles.commentsTitle}>Propose a Match</Text>
              <TouchableOpacity onPress={() => setProposalPost(null)} disabled={sendingProposal}>
                <Feather name="x" size={20} color={Colors.boneDim} />
              </TouchableOpacity>
            </View>
            <Text style={styles.emptyComments}>
              Write a thoughtful introduction to {proposalPost?.firstName ?? "this person"}. Sending it expresses romantic interest; a match is created only when interest is mutual.
            </Text>
            <TextInput
              value={proposalDraft}
              onChangeText={setProposalDraft}
              placeholder="Hi! I enjoyed your post and would love to get to know you..."
              placeholderTextColor={Colors.boneGhost}
              maxLength={300}
              multiline
              style={[styles.commentInput, { minHeight: 110, textAlignVertical: "top" }]}
              editable={!sendingProposal}
            />
            <TouchableOpacity
              onPress={handleSendProposal}
              disabled={sendingProposal || !proposalDraft.trim()}
              style={[styles.createBtn, { alignSelf: "stretch", justifyContent: "center", opacity: sendingProposal || !proposalDraft.trim() ? 0.55 : 1 }]}
            >
              {sendingProposal ? <ActivityIndicator color={Colors.night} /> : <Text style={styles.createBtnText}>Send proposal</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Action / Context Menu Modal */}
      <Modal
        visible={commentPost !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setCommentPost(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.commentsSheet}>
            <View style={styles.commentsHeader}>
              <Text style={styles.commentsTitle}>{t("posts.comments")}</Text>
              <TouchableOpacity onPress={() => setCommentPost(null)}>
                <Feather name="x" size={20} color={Colors.boneDim} />
              </TouchableOpacity>
            </View>
            {commentsLoading ? (
              <ActivityIndicator color={Colors.trust} />
            ) : comments.length === 0 ? (
              <Text style={styles.emptyComments}>{t("posts.noComments")}</Text>
            ) : (
              <FlatList
                data={comments}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                  <Text style={styles.commentText}>
                    <Text style={styles.commentAuthor}>{item.firstName} </Text>
                    {item.text}
                  </Text>
                )}
              />
            )}
            <View style={styles.commentInputRow}>
              <TextInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder={t("posts.commentPlaceholder")}
                placeholderTextColor={Colors.boneGhost}
                maxLength={300}
                style={styles.commentInput}
              />
              <TouchableOpacity onPress={handleSendComment} disabled={sendingComment || !commentDraft.trim()}>
                {sendingComment ? (
                  <ActivityIndicator size="small" color={Colors.trust} />
                ) : (
                  <Text style={styles.sendComment}>{t("posts.sendComment")}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Action / Context Menu Modal */}
      <Modal
        visible={isActionModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsActionModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setIsActionModalOpen(false)}
        >
          <View style={styles.actionSheet}>
            {selectedPost?.isOwn ? (
              <TouchableOpacity
                style={[styles.actionRow, styles.actionRowDanger]}
                onPress={() => selectedPost && handleDeletePost(selectedPost)}
              >
                <Feather name="trash-2" size={18} color={Colors.coral} />
                <Text style={[styles.actionText, { color: Colors.coral }]}>{t("posts.delete")}</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.actionRow}
                  onPress={() => {
                    setIsActionModalOpen(false);
                    setReportReason("");
                    setIsReportModalOpen(true);
                  }}
                >
                  <Feather name="flag" size={18} color={Colors.bone} />
                  <Text style={styles.actionText}>{t("posts.report")}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.actionRow}
                  onPress={() => selectedPost && handleHideAuthor(selectedPost)}
                >
                  <Feather name="eye-off" size={18} color={Colors.bone} />
                  <Text style={styles.actionText}>{t("posts.hideAuthor")}</Text>
                </TouchableOpacity>
              </>
            )}

            <TouchableOpacity
              style={[styles.actionRow, styles.cancelActionRow]}
              onPress={() => setIsActionModalOpen(false)}
            >
              <Text style={styles.cancelText}>{t("matches.cancel")}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Report Modal */}
      <Modal
        visible={isReportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsReportModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setIsReportModalOpen(false)}
        >
          <View style={styles.reportModal}>
            <Text style={styles.reportTitle}>{t("matches.report")}</Text>
            <View style={styles.reasonList}>
              {[
                { id: "harassment", label: t("matches.reasonHarassment") },
                { id: "wrong_intent", label: t("matches.reasonInappropriate") },
                { id: "fake_profile", label: t("matches.reasonFake") },
                { id: "other", label: t("matches.reasonOther") },
              ].map((r) => (
                <TouchableOpacity
                  key={r.id}
                  style={[styles.reasonOption, reportReason === r.id && styles.reasonOptionSelected]}
                  onPress={() => setReportReason(r.id)}
                >
                  <Text
                    style={[
                      styles.reasonOptionText,
                      reportReason === r.id && styles.reasonOptionTextSelected,
                    ]}
                  >
                    {r.label}
                  </Text>
                  {reportReason === r.id && <Feather name="check" size={16} color={Colors.gold} />}
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.reportModalActions}>
              <TouchableOpacity
                style={styles.reportCancelBtn}
                onPress={() => setIsReportModalOpen(false)}
              >
                <Text style={styles.reportCancelText}>{t("matches.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.reportSubmitBtn}
                onPress={handleReportPost}
                disabled={isReporting || !reportReason}
              >
                {isReporting ? (
                  <ActivityIndicator size="small" color={Colors.night} />
                ) : (
                  <Text style={styles.reportSubmitText}>{t("matches.report")}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Create Post Modal */}
      <CreatePostModal
        visible={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {
          setIsCreateModalOpen(false);
          fetchFeed(null, true);
        }}
        apiBaseUrl={apiBaseUrl}
        token={token}
        userId={userId}
      />
    </View>
  );
}

// =============================================================================
// CREATE POST MODAL COMPONENT
// =============================================================================

function CreatePostModal({
  visible,
  onClose,
  onSuccess,
  apiBaseUrl,
  token,
  userId,
}: {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  apiBaseUrl: string;
  token: string | null;
  userId: string | null;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [photoUris, setPhotoUris] = useState<string[]>([]);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [videoMimeType, setVideoMimeType] = useState<"video/mp4" | "video/quicktime" | null>(null);
  const [videoSizeBytes, setVideoSizeBytes] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetForm = () => {
    setText("");
    setPhotoUris([]);
    setVideoUri(null);
    setVideoMimeType(null);
    setVideoSizeBytes(null);
    setErrorMessage(null);
    setIsSubmitting(false);
  };

  const handlePickPhoto = async () => {
    if (videoUri || photoUris.length >= 10) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setErrorMessage(t("posts.photoPermissionRequired"));
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: Math.max(1, 10 - photoUris.length),
        quality: 0.8,
        orderedSelection: true,
      });
      if (!res.canceled && res.assets?.length) {
        setPhotoUris((prev) => [...prev, ...res.assets.map((asset) => asset.uri)].slice(0, 10));
      }
    } catch {
      // non-fatal
    }
  };

  const handlePickVideo = async () => {
    if (photoUris.length > 0 || videoUri) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setErrorMessage(t("posts.photoPermissionRequired"));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        videoMaxDuration: 60,
        quality: 1,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const videoUriLower = asset.uri.toLowerCase();
      const mime = asset.mimeType?.toLowerCase() || (videoUriLower.includes(".mov") ? "video/quicktime" : videoUriLower.includes(".mp4") ? "video/mp4" : "");
      if (mime !== "video/mp4" && mime !== "video/quicktime") {
        setErrorMessage("Please choose an MP4 or MOV video.");
        return;
      }
      if (asset.fileSize && asset.fileSize > 6 * 1024 * 1024) {
        setErrorMessage("Videos must be 6 MB or smaller. Choose a shorter clip.");
        return;
      }
      setVideoUri(asset.uri);
      setVideoMimeType(mime);
      setVideoSizeBytes(asset.fileSize ?? null);
      setErrorMessage(null);
    } catch {
      setErrorMessage("We couldn't open your videos. Please try again.");
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotoUris((prev) => prev.filter((_, i) => i !== index));
  };

  const handlePublish = async () => {
    if (!token || !userId) return;
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > 200) return;
    if (photoUris.length === 0 && !videoUri) {
      setErrorMessage("Add at least one photo or one video.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const uploadedPaths: string[] = [];
      let uploadedVideoPath: string | null = null;

      if (videoUri && videoMimeType) {
        if (videoSizeBytes && videoSizeBytes > 6 * 1024 * 1024) {
          throw new Error("Videos must be 6 MB or smaller.");
        }
        const urlResponse = await fetch(`${apiBaseUrl}/api/posts/media/video/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ mimeType: videoMimeType }),
        });
        if (!urlResponse.ok) {
          const err = await urlResponse.json().catch(() => ({}));
          throw new Error(err.message || "Failed to prepare video upload.");
        }
        const { path, token: uploadToken } = await urlResponse.json();
        let binary: Uint8Array;
        if (Platform.OS === "web") {
          const response = await fetch(videoUri);
          if (!response.ok) throw new Error("Could not read the selected video.");
          binary = new Uint8Array(await response.arrayBuffer());
        } else {
          const base64 = await FileSystem.readAsStringAsync(videoUri, { encoding: "base64" });
          binary = new Uint8Array(decodeBase64ToArrayBuffer(base64));
        }
        if (!binary.length || binary.length > 6 * 1024 * 1024) {
          throw new Error("Videos must be 6 MB or smaller. Choose a shorter clip.");
        }
        const storageClient = getSupabaseClient();
        if (!storageClient) throw new Error("Storage is not configured. Please try again later.");
        const fileBody = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength) as ArrayBuffer;
        const { error: uploadError } = await storageClient.storage
          .from("post-videos")
          .uploadToSignedUrl(path, uploadToken, fileBody, { contentType: videoMimeType });
        if (uploadError) throw new Error(uploadError.message || "Failed to upload video.");

        const confirmResponse = await fetch(`${apiBaseUrl}/api/posts/media/video/confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ path, mimeType: videoMimeType }),
        });
        if (!confirmResponse.ok) {
          const err = await confirmResponse.json().catch(() => ({}));
          throw new Error(err.message || err.code || "Failed to confirm video.");
        }
        uploadedVideoPath = path;
      }

      // Upload and confirm photos
      for (const uri of photoUris) {
        // Compress to JPEG <= 500 KB
        const manip = await ImageManipulator.manipulateAsync(
          uri,
          [{ resize: { width: 1000 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
        );

        // Get signed upload URL
        const uploadUrlRes = await fetch(`${apiBaseUrl}/api/posts/media/upload-url`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!uploadUrlRes.ok) {
          const err = await uploadUrlRes.json().catch(() => ({}));
          throw new Error(err.message || "Failed to get upload URL");
        }

        const { path, token: uploadToken } = await uploadUrlRes.json();

        // Read binary and upload
        let binary: Uint8Array;
        if (Platform.OS === "web") {
          const imageResponse = await fetch(manip.uri);
          if (!imageResponse.ok) throw new Error("Could not read the selected image.");
          binary = new Uint8Array(await imageResponse.arrayBuffer());
        } else {
          const base64 = await FileSystem.readAsStringAsync(manip.uri, { encoding: "base64" });
          binary = new Uint8Array(decodeBase64ToArrayBuffer(base64));
        }
        if (binary.length === 0 || binary.length > 2 * 1024 * 1024) {
          throw new Error("Post images must be smaller than 2 MB after compression.");
        }

        const storageClient = getSupabaseClient();
        if (!storageClient) throw new Error("Storage is not configured. Please try again later.");
        const fileBody = binary.buffer.slice(
          binary.byteOffset,
          binary.byteOffset + binary.byteLength,
        ) as ArrayBuffer;
        const { error: uploadError } = await storageClient.storage
          .from("post-photos")
          .uploadToSignedUrl(path, uploadToken, fileBody, { contentType: "image/jpeg" });

        if (uploadError) throw new Error(uploadError.message || "Failed to upload image");

        // Confirm
        const confirmRes = await fetch(`${apiBaseUrl}/api/posts/media/confirm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ path }),
        });

        if (!confirmRes.ok) {
          const err = await confirmRes.json().catch(() => ({}));
          throw new Error(err.message || err.code || "Failed to confirm image");
        }
        uploadedPaths.push(path);
      }

      // Create post
      const createRes = await fetch(`${apiBaseUrl}/api/posts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: trimmed,
          photoPaths: uploadedPaths,
          ...(uploadedVideoPath ? { videoPath: uploadedVideoPath } : {}),
        }),
      });

      if (!createRes.ok) {
        const err = await createRes.json().catch(() => ({}));
        if (err.code === "POST_CONTACT_INFO") {
          setErrorMessage(t("errors.postContactInfo"));
        } else if (err.code === "POST_DAILY_LIMIT") {
          setErrorMessage(t("errors.postDailyLimit"));
        } else if (err.code === "MAX_ACTIVE_POSTS") {
          setErrorMessage(t("errors.maxActivePosts"));
        } else if (err.code === "POST_TOO_LONG") {
          setErrorMessage(t("errors.postTooLong"));
        } else {
          setErrorMessage(t("errors.generic"));
        }
        setIsSubmitting(false);
        return;
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      resetForm();
      Alert.alert(t("posts.pendingReview"));
      onSuccess();
    } catch (error) {
      setErrorMessage(error instanceof Error && error.message ? error.message : t("errors.generic"));
      setIsSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.createModalContainer}>
        {/* Header */}
        <View style={styles.createModalHeader}>
          <TouchableOpacity onPress={onClose} style={styles.createCancelBtn}>
            <Text style={styles.createCancelText}>{t("matches.cancel")}</Text>
          </TouchableOpacity>
          <Text style={styles.createModalTitle}>{t("posts.newPost")}</Text>
          <TouchableOpacity
            style={[styles.publishBtn, (text.trim().length === 0 || isSubmitting) && styles.publishBtnDisabled]}
            onPress={handlePublish}
            disabled={text.trim().length === 0 || isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color={Colors.night} />
            ) : (
              <Text style={styles.publishBtnText}>{t("posts.publish")}</Text>
            )}
          </TouchableOpacity>
        </View>

        {errorMessage && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
          </View>
        )}

        <View style={styles.createModalBody}>
          <TextInput
            style={styles.createInput}
            multiline
            placeholder={t("posts.textPlaceholder")}
            placeholderTextColor={Colors.boneGhost}
            value={text}
            onChangeText={setText}
            maxLength={200}
            autoFocus
          />

          <View style={styles.counterRow}>
            <Text style={styles.counterText}>{text.length}/200</Text>
          </View>

          {/* Choose one media type per post: up to ten photos or one video. */}
          <View style={styles.photoPickerRow}>
            {photoUris.map((uri, idx) => (
              <View key={idx} style={styles.pickedPhotoWrapper}>
                <Image source={{ uri }} style={styles.pickedPhoto} contentFit="cover" />
                <TouchableOpacity
                  style={styles.removePhotoBtn}
                  onPress={() => handleRemovePhoto(idx)}
                >
                  <Feather name="x" size={14} color="#FFF" />
                </TouchableOpacity>
              </View>
            ))}

            {!videoUri && photoUris.length < 10 && (
              <TouchableOpacity
                style={styles.addPhotoSlot}
                onPress={handlePickPhoto}
                activeOpacity={0.7}
              >
                <Feather name="camera" size={20} color={Colors.boneDim} />
                <Text style={styles.addPhotoSlotText}>{t("posts.addPhoto")}</Text>
              </TouchableOpacity>
            )}
            {videoUri && (
              <View style={styles.pickedPhotoWrapper}>
                <SelectedVideoPreview uri={videoUri} />
                <TouchableOpacity style={styles.removePhotoBtn} onPress={() => { setVideoUri(null); setVideoMimeType(null); setVideoSizeBytes(null); }}>
                  <Feather name="x" size={14} color="#FFF" />
                </TouchableOpacity>
              </View>
            )}
            {!videoUri && photoUris.length === 0 && (
              <TouchableOpacity style={styles.addPhotoSlot} onPress={handlePickVideo} activeOpacity={0.7}>
                <Feather name="video" size={20} color={Colors.boneDim} />
                <Text style={styles.addPhotoSlotText}>Add video</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// =============================================================================
// STYLES
// =============================================================================

const styles = StyleSheet.create({
  photoCarousel: {
    width: SCREEN_WIDTH,
    alignSelf: "center",
    position: "relative",
    backgroundColor: "#050505",
  },
  carouselPhoto: {
    width: SCREEN_WIDTH,
    height: Math.min(SCREEN_WIDTH * 1.18, 620),
    backgroundColor: "#050505",
  },
  mediaInteractionLayer: {
    position: "relative",
  },
  sideActions: {
    position: "absolute",
    right: 12,
    bottom: 30,
    gap: 12,
  },
  sideActionButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  proposeMatchButton: {
    position: "absolute",
    bottom: 24,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: Colors.gold,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 24,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  proposeMatchText: {
    color: Colors.night,
    fontSize: 13,
    fontWeight: "800",
  },
  captionMore: {
    color: Colors.trust,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },
  photoDots: {
    position: "absolute",
    bottom: 10,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  photoDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.48)",
  },
  photoDotActive: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#FFFFFF",
  },
  container: {
    flex: 1,
    backgroundColor: Colors.night,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
  },
  feedTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.bone,
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
  },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.gold,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  createBtnText: {
    color: Colors.night,
    fontSize: 12,
    fontWeight: "700",
  },
  listContent: {
    paddingHorizontal: 0,
    paddingVertical: 0,
    gap: 0,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: Colors.boneDim,
    textAlign: "center",
  },
  card: {
    backgroundColor: Colors.inkRaised,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.divider,
    padding: 14,
    gap: 10,
  },
  immersiveCard: {
    borderRadius: 0,
    borderWidth: 0,
    padding: 0,
    gap: 8,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  authorInfo: {
    gap: 2,
  },
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  authorName: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.bone,
  },
  verifiedIcon: {
    marginTop: 1,
  },
  authorLocation: {
    fontSize: 11,
    color: Colors.boneGhost,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  timeText: {
    fontSize: 11,
    color: Colors.boneGhost,
  },
  moreBtn: {
    padding: 4,
  },
  postText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.bone,
  },
  photoContainer: {
    width: "100%",
    borderRadius: 12,
    overflow: "hidden",
    marginTop: 4,
  },
  photoGrid: {
    flexDirection: "row",
    gap: 6,
  },
  postPhoto: {
    width: "100%",
    height: 220,
    borderRadius: 10,
    backgroundColor: Colors.ink,
  },
  halfPhoto: {
    flex: 1,
    height: 180,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.divider,
  },
  likeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  heartFilled: {
    transform: [{ scale: 1.05 }],
  },
  likeCount: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.boneDim,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  commentsSheet: {
    height: "70%",
    backgroundColor: Colors.inkRaised,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    gap: 12,
  },
  commentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  commentsTitle: {
    color: Colors.bone,
    fontSize: 17,
    fontFamily: "Inter_700Bold",
  },
  emptyComments: {
    color: Colors.boneDim,
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 24,
  },
  commentText: {
    color: Colors.bone,
    fontSize: 14,
    paddingVertical: 8,
  },
  commentAuthor: {
    color: Colors.trust,
    fontFamily: "Inter_700Bold",
  },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.divider,
    paddingTop: 10,
  },
  commentInput: {
    flex: 1,
    color: Colors.bone,
    backgroundColor: Colors.ink,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendComment: {
    color: Colors.trust,
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  actionSheet: {
    backgroundColor: Colors.inkRaised,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    gap: 8,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Colors.ink,
  },
  actionRowDanger: {
    backgroundColor: "rgba(239, 68, 68, 0.12)",
  },
  actionText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.bone,
  },
  cancelActionRow: {
    marginTop: 4,
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  cancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.boneGhost,
    textAlign: "center",
  },
  reportModal: {
    margin: 20,
    backgroundColor: Colors.inkRaised,
    borderRadius: 20,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: Colors.divider,
  },
  reportTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.bone,
  },
  reasonList: {
    gap: 8,
  },
  reasonOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 10,
    backgroundColor: Colors.ink,
  },
  reasonOptionSelected: {
    borderWidth: 1,
    borderColor: Colors.gold,
  },
  reasonOptionText: {
    fontSize: 13,
    color: Colors.bone,
  },
  reasonOptionTextSelected: {
    fontWeight: "700",
    color: Colors.gold,
  },
  reportModalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 8,
  },
  reportCancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  reportCancelText: {
    fontSize: 13,
    color: Colors.boneGhost,
  },
  reportSubmitBtn: {
    backgroundColor: Colors.gold,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  reportSubmitText: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.night,
  },
  createModalContainer: {
    flex: 1,
    backgroundColor: Colors.night,
  },
  createModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
  },
  createModalTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.bone,
  },
  createCancelBtn: {
    padding: 4,
  },
  createCancelText: {
    fontSize: 14,
    color: Colors.boneGhost,
  },
  publishBtn: {
    backgroundColor: Colors.gold,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 18,
  },
  publishBtnDisabled: {
    opacity: 0.4,
  },
  publishBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.night,
  },
  errorBanner: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(239, 68, 68, 0.3)",
  },
  errorBannerText: {
    color: Colors.coral,
    fontSize: 12,
    fontWeight: "600",
  },
  createModalBody: {
    padding: 16,
    gap: 12,
  },
  createInput: {
    fontSize: 15,
    lineHeight: 22,
    color: Colors.bone,
    minHeight: 120,
    textAlignVertical: "top",
  },
  counterRow: {
    alignItems: "flex-end",
  },
  counterText: {
    fontSize: 11,
    color: Colors.boneGhost,
  },
  photoPickerRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  pickedPhotoWrapper: {
    position: "relative",
    width: 90,
    height: 90,
    borderRadius: 10,
    overflow: "hidden",
  },
  pickedPhoto: {
    width: "100%",
    height: "100%",
  },
  removePhotoBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(0,0,0,0.65)",
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  addPhotoSlot: {
    width: 90,
    height: 90,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.divider,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  addPhotoSlotText: {
    fontSize: 10,
    color: Colors.boneDim,
  },
});
