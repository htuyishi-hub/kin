import { Feather } from "@expo/vector-icons";
import {
  useGetMatch,
  useGetMessages,
  useMarkPhaseComplete,
} from "@workspace/api-client-react";
import * as Haptics from "expo-haptics";
import * as FileSystem from "expo-file-system/legacy";
import * as DocumentPicker from "expo-document-picker";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation, getCurrentLanguage } from "@workspace/i18n";

function formatShortName(fullName: string | null | undefined): string {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0].length > 12 ? `${parts[0].slice(0, 11)}…` : parts[0];
  if (parts.length === 1) return first;
  return `${first} ${parts[1][0]}.`;
}

import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import { useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState, RecordingPresets, AudioModule } from "expo-audio";
import { getChatVoiceSignedUrl } from "@/services/voiceIntroService";
import { encryptMessage, decryptMessage, encryptChatAttachment, decryptChatAttachment } from "@/services/e2eeService";
import { ProfilePhoto } from "@/components/ProfilePhoto";

// Keep voice-note playback exclusive across every message bubble and the recording preview.
let activeMatchVoicePlayer: any = null;


type MessageItem = {
  id: string;
  matchId: string;
  senderId: string;
  content: string;
  phase: number;
  promptKey?: string | null;
  promptText?: string | null;
  isSystem: boolean;
  mediaType?: "text" | "voice" | "file" | "gift" | "game_prompt" | "date_invite";
  mediaUrl?: string | null;
  reactions?: Record<string, string[]>;
  gameData?: { question: string; answers: Record<string, string> } | null;
  readAt?: string | null;
  replyToId?: string | null;
  replyTo?: { id?: string; senderId?: string; content?: string; mediaType?: string | null } | null;
  editedAt?: string | null;
  deletedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
};

type OptimisticMessage = MessageItem & {
  status: "sending" | "sent" | "failed";
  localPlaintext: string;
};

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function getDateKey(isoDateStr: string): string {
  const d = new Date(isoDateStr);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateDivider(isoDateStr: string, t: (key: string) => string): string {
  const d = new Date(isoDateStr);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

  const dateKey = getDateKey(isoDateStr);
  if (dateKey === todayKey) return t("matches.today");
  if (dateKey === yesterdayKey) return t("matches.yesterday");

  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

function makeVoiceWaveform(seed: string, count = 28): number[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return Array.from({ length: count }, (_, i) => {
    hash = (hash * 1664525 + 1013904223) | 0;
    const envelope = 0.35 + 0.65 * Math.abs(Math.sin((i + 2) * 0.57));
    return 3 + Math.round((0.15 + ((hash >>> 0) / 4294967295) * 0.85) * envelope * 17);
  });
}

function formatVoiceTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatMessageTime(isoDateStr: string): string {
  const d = new Date(isoDateStr);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function MessageTicks({
  status,
  deliveredAt,
  readAt,
  onRetry,
}: {
  status?: "sending" | "sent" | "failed";
  deliveredAt?: string | null;
  readAt?: string | null;
  onRetry?: () => void;
}) {
  if (status === "failed") {
    return (
      <TouchableOpacity onPress={onRetry} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
        <Feather name="alert-circle" size={13} color="#EF4444" />
      </TouchableOpacity>
    );
  }
  if (status === "sending") {
    return <Feather name="clock" size={11} color="#94A3B8" />;
  }
  if (readAt) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Feather name="check" size={12} color="#22C55E" />
        <Feather name="check" size={12} color="#22C55E" style={{ marginLeft: -6 }} />
      </View>
    );
  }
  if (deliveredAt) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Feather name="check" size={12} color="#94A3B8" />
        <Feather name="check" size={12} color="#94A3B8" style={{ marginLeft: -6 }} />
      </View>
    );
  }
  return <Feather name="check" size={12} color="#94A3B8" />;
}

function MatchVoicePlayer({
  path,
  durationMs,
  colors,
  token,
}: {
  path: string;
  durationMs?: number | null;
  colors: any;
  token: string | null;
}) {
  const [audioUri, setAudioUri] = useState<string | null>(() => {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return null;
  });
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [playWhenReady, setPlayWhenReady] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const loadedUriRef = useRef<string | null>(null);

  const player = useAudioPlayer(null, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const isPlaying = status.playing;
  const waveform = useMemo(() => makeVoiceWaveform(path), [path]);
  const totalDuration = status.duration > 0 ? status.duration : (durationMs || 0) / 1000;
  const playbackProgress = totalDuration > 0
    ? Math.min(1, Math.max(0, status.currentTime / totalDuration))
    : 0;

  const loadVoice = useCallback(async (forceRefresh = false): Promise<string | null> => {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      setAudioUri(path);
      return path;
    }
    const signed = await getChatVoiceSignedUrl(path, token, forceRefresh);
    if (signed) {
      setAudioUri(signed);
      return signed;
    }
    return null;
  }, [path, token]);

  useEffect(() => {
    let active = true;
    setPlaybackError(null);
    loadVoice().then((uri) => {
      if (!active) return;
      if (!uri) {
        setPlaybackError("This voice message could not be loaded. Tap to retry.");
        return;
      }
      if (loadedUriRef.current !== uri) {
        player.replace({ uri });
        loadedUriRef.current = uri;
      }
    }).catch((error) => {
      if (active) setPlaybackError(error instanceof Error ? error.message : "Unable to load voice message.");
    });
    return () => { active = false; };
  }, [loadVoice, player]);

  useEffect(() => {
    if (!playWhenReady || !status.isLoaded) return;
    if (activeMatchVoicePlayer && activeMatchVoicePlayer !== player) {
      activeMatchVoicePlayer.pause();
    }
    activeMatchVoicePlayer = player;
    player.play();
    setPlayWhenReady(false);
  }, [playWhenReady, status.isLoaded, player]);

  useEffect(() => {
    if (status.didJustFinish && activeMatchVoicePlayer === player) {
      activeMatchVoicePlayer = null;
    }
  }, [status.didJustFinish, player]);

  const togglePlay = async () => {
    if (isPlaying) {
      player.pause();
      if (activeMatchVoicePlayer === player) activeMatchVoicePlayer = null;
      return;
    }

    setIsLoadingAudio(true);
    setPlaybackError(null);
    try {
      await AudioModule.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      let uri = audioUri;
      if (!uri || playbackError) uri = await loadVoice(true);
      if (!uri) throw new Error("This voice message could not be downloaded. Check the connection and tap to retry.");

      if (loadedUriRef.current !== uri) {
        player.replace({ uri });
        loadedUriRef.current = uri;
        setPlayWhenReady(true);
        return;
      }

      if (!status.isLoaded) {
        setPlayWhenReady(true);
        return;
      }

      if (activeMatchVoicePlayer && activeMatchVoicePlayer !== player) {
        activeMatchVoicePlayer.pause();
      }
      activeMatchVoicePlayer = player;
      player.play();
    } catch (error) {
      setPlaybackError(error instanceof Error ? error.message : "Unable to play this voice message.");
      if (activeMatchVoicePlayer === player) activeMatchVoicePlayer = null;
    } finally {
      setIsLoadingAudio(false);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.voiceHeaderPill, { backgroundColor: colors.secondary, borderColor: colors.border }]}
      onPress={togglePlay}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={playbackError ? "Retry voice message" : isPlaying ? "Pause voice message" : "Play voice message"}
    >
      {isLoadingAudio || status.isBuffering || playWhenReady
        ? <ActivityIndicator size="small" color={colors.primary} />
        : <Feather name={playbackError ? "alert-circle" : isPlaying ? "pause" : "play"} size={13} color={playbackError ? "#EF4444" : colors.primary} />}
      <View style={{ flexDirection: "row", alignItems: "center", height: 24, gap: 2, flex: 1 }}>
        {waveform.map((height, index) => (
          <View
            key={index}
            style={{
              width: 2,
              height,
              borderRadius: 2,
              backgroundColor: index / waveform.length <= playbackProgress ? colors.primary : colors.mutedForeground,
              opacity: index / waveform.length <= playbackProgress ? 1 : 0.65,
            }}
          />
        ))}
      </View>
      <Text style={[styles.voiceHeaderText, { color: colors.foreground }]}>
        {formatVoiceTime(status.currentTime * 1000)} / {formatVoiceTime(totalDuration * 1000)}
      </Text>
    </TouchableOpacity>
  );
}

function useMatchWebSocket(
  matchId: string,
  token: string | null,
  userId: string | null,
  onNewIncoming?: () => void,
  onTyping?: (typingUserId: string) => void
) {
  const queryClient = useQueryClient();
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const [isConnected, setIsConnected] = useState(true);

  const sendWsMessage = useCallback((payload: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const connect = useCallback(() => {
    if (!token || !mountedRef.current) return;

    const apiBaseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");

    const wsUrl = apiBaseUrl.replace(/^http/, "ws") + "/ws";

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        ws.send(JSON.stringify({ type: "auth", token }));
        ws.send(JSON.stringify({ type: "subscribe", matchId }));
        ws.send(JSON.stringify({ type: "delivered", matchId }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as Record<string, any>;
          if (msg.type === "new_message" && msg.message) {
            const incoming = msg.message as MessageItem;
            onNewIncoming?.();
            queryClient.setQueryData<MessageItem[]>(
              ["getMessages", matchId],
              (prev) => {
                if (!prev) return [incoming];
                const exists = prev.some((m) => m.id === incoming.id);
                if (exists) return prev;
                return [...prev, incoming];
              }
            );
            if (incoming.senderId !== userId) {
              fetch(`${apiBaseUrl}/api/matches/${matchId}/read`, {
                method: "POST",
                headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
              }).catch(() => {});
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "delivered", matchId }));
              }
            }
          } else if (
            (msg.type === "typing" || msg.type === "typing_stop") &&
            msg.matchId === matchId &&
            msg.userId !== userId
          ) {
            onTyping?.(msg.type === "typing" ? msg.userId : "");
          } else if (msg.type === "messages_delivered" && msg.matchId === matchId) {
            queryClient.setQueryData<MessageItem[]>(
              ["getMessages", matchId],
              (prev) =>
                prev?.map((m) =>
                  m.senderId === userId && !m.deliveredAt ? { ...m, deliveredAt: msg.deliveredAt } : m
                )
            );
          } else if (msg.type === "messages_read" && msg.matchId === matchId) {
            queryClient.setQueryData<MessageItem[]>(
              ["getMessages", matchId],
              (prev) =>
                prev?.map((m) =>
                  m.senderId === userId && !m.readAt
                    ? { ...m, readAt: msg.readAt, deliveredAt: m.deliveredAt || msg.readAt }
                    : m
                )
            );
          } else if (msg.type === "message_reaction" && msg.matchId === matchId && msg.messageId) {
            queryClient.setQueryData<MessageItem[]>(
              ["getMessages", matchId],
              (prev) => prev?.map((m) =>
                m.id === msg.messageId ? { ...m, reactions: msg.reactions || {} } : m
              )
            );
          } else if (msg.type === "message_edited" && msg.message && msg.message.matchId === matchId) {
            const updated = msg.message;
            queryClient.setQueryData<MessageItem[]>(
              ["getMessages", matchId],
              (prev) => prev?.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
            );
          } else if (msg.type === "message_deleted" && msg.matchId === matchId) {
            queryClient.setQueryData<MessageItem[]>(
              ["getMessages", matchId],
              (prev) =>
                prev?.map((m) =>
                  m.id === msg.messageId
                    ? { ...m, deletedAt: msg.deletedAt || new Date().toISOString(), content: "" }
                    : m
                )
            );
          } else if (msg.type === "phase_updated" && msg.match) {
            queryClient.setQueryData(["getMatch", matchId], msg.match);
          }
        } catch {
          // ignore parse errors
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        wsRef.current = null;
        if (mountedRef.current) {
          reconnectTimer.current = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        setIsConnected(false);
        ws.close();
      };
    } catch {
      setIsConnected(false);
    }
  }, [matchId, token, userId, queryClient, onNewIncoming, onTyping]);

  useEffect(() => {
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connect]);

  return { isConnected, sendWsMessage };
}

type ListItem =
  | {
      type: "date_divider";
      id: string;
      text: string;
    }
  | {
      type: "message";
      id: string;
      message: MessageItem & { status?: "sending" | "sent" | "failed"; localPlaintext?: string };
      isLastInGroup: boolean;
      timeText: string;
    };

export default function MatchScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const { userId, token } = useAuth();
  const { t } = useTranslation();

  const phaseLabels: Record<number, string> = {
    1: t("matches.phaseValues"),
    2: t("matches.phaseVision"),
    3: t("matches.phaseFreeTalk"),
  };

  const [content, setContent] = useState("");
  const [pendingVoiceUri, setPendingVoiceUri] = useState<string | null>(null);
  const [isSendingVoice, setIsSendingVoice] = useState(false);
  const [isSendingAttachment, setIsSendingAttachment] = useState(false);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [decryptionErrors, setDecryptionErrors] = useState<Record<string, boolean>>({});
  const getReadableMessageText = (message: Pick<MessageItem, "id" | "content">): string => {
    if (decryptedMap[message.id] !== undefined) return decryptedMap[message.id];
    if (message.content.startsWith("e2ee:v1:")) {
      return decryptionErrors[message.id]
        ? "This encrypted message could not be decrypted on this device."
        : "Decrypting message…";
    }
    return message.content;
  };
  const [optimisticMessages, setOptimisticMessages] = useState<OptimisticMessage[]>([]);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [showNewMessagesPill, setShowNewMessagesPill] = useState(false);

  // Part 2 state: replies, edits, actions, reporting, typing
  const [replyingToMessage, setReplyingToMessage] = useState<MessageItem | null>(null);
  const [editingMessage, setEditingMessage] = useState<MessageItem | null>(null);
  const [actionTargetMessage, setActionTargetMessage] = useState<MessageItem | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>("");
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [reportError, setReportError] = useState("");
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [activeGiftOverlay, setActiveGiftOverlay] = useState<string | null>(null);
  const [gameAnswersDraft, setGameAnswersDraft] = useState<Record<string, string>>({});
  const [unlockedReadTimes, setUnlockedReadTimes] = useState<Record<string, string | null>>({});
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [liveLocationActive, setLiveLocationActive] = useState(false);
  const [liveEta, setLiveEta] = useState<{ distanceMeters: number; etaMinutes: number } | null>(null);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [wingmanLoading, setWingmanLoading] = useState(false);

  useEffect(() => {
    if (!token || !matchId) return;
    const baseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");
    const fetchLoc = () => {
      fetch(`${baseUrl}/api/matches/${matchId}/location`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          setLiveLocationActive(Boolean(d.myLocation));
          if (typeof d.distanceMeters === "number" && typeof d.etaMinutes === "number") {
            setLiveEta({ distanceMeters: d.distanceMeters, etaMinutes: d.etaMinutes });
          } else {
            setLiveEta(null);
          }
        })
        .catch(() => {});
    };
    fetchLoc();
    const id = setInterval(fetchLoc, 5000);
    return () => clearInterval(id);
  }, [token, matchId]);

  const handleShareLiveLocation = async () => {
    if (!token || !matchId) return;
    const baseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const res = await fetch(`${baseUrl}/api/matches/${matchId}/location/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      });
      if (res.ok) {
        Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
        setLiveLocationActive(true);
      }
    } catch {}
  };

  const handleStopLiveLocation = async () => {
    if (!token || !matchId) return;
    setLiveLocationActive(false);
    const baseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");
    fetch(`${baseUrl}/api/matches/${matchId}/location/stop`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  };

  const handleTriggerSos = async () => {
    const partnerName = match?.otherUserName || "kinn Member";
    let lat: number | string = -1.9536;
    let lon: number | string = 30.0905;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === "granted") {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        lat = pos.coords.latitude;
        lon = pos.coords.longitude;
      }
    } catch {}
    Share.share({
      message: t("location.sosMessage", { name: partnerName, lat, lon }),
    }).catch(() => {});
  };
  const [dateSpots, setDateSpots] = useState<Array<{ id: string; name: string; area: string; emoji: string }>>([]);
  const [dateTimeText, setDateTimeText] = useState("Saturday 4:00 PM");

  const flatRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  const mobileApiBaseUrl =
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.VITE_API_URL ??
    (process.env.EXPO_PUBLIC_DOMAIN
      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
      : "https://kin-x81d.onrender.com");

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!token || messageId.startsWith("local-")) return;
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/messages/react`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messageId, emoji }),
      });
      if (res.ok) {
        Haptics.selectionAsync?.();
        refetchMessages();
      }
    } catch {}
  }

  async function handleSendGamePrompt() {
    if (!token) return;
    const questions = [
      t("playground.icebreaker1"),
      t("playground.icebreaker2"),
      t("playground.icebreaker3"),
    ];
    const question = questions[Math.floor(Math.random() * questions.length)];
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          content: question,
          mediaType: "game_prompt",
          gameData: { question, answers: {} },
        }),
      });
      if (res.ok) {
        refetchMessages();
      }
    } catch {}
  }

  async function handleSubmitGameAnswer(messageId: string) {
    const answer = (gameAnswersDraft[messageId] || "").trim();
    if (!answer || !token) return;
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/game/answer`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messageId, answer }),
      });
      if (res.ok) {
        setGameAnswersDraft((prev) => ({ ...prev, [messageId]: "" }));
        refetchMessages();
      }
    } catch {}
  }

  async function handleReviveMatch() {
    if (!token) return;
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/revive`, {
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
      }
    } catch {}
  }

  async function handlePeekReadReceipt() {
    if (!token) return;
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/read-peek`, {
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
        if (data.readTimes) setUnlockedReadTimes(data.readTimes);
      }
    } catch {}
  }

  const chatRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const chatRecorderState = useAudioRecorderState(chatRecorder, 100);
  const [webLiveMeter, setWebLiveMeter] = useState(0.08);
  const nativeLiveMeter = typeof chatRecorderState.metering === "number"
    ? Math.max(0.06, Math.min(1, (chatRecorderState.metering + 60) / 60))
    : 0.08;
  const liveMeter = Platform.OS === "web" ? webLiveMeter : nativeLiveMeter;
  const recordingWaveform = useMemo(
    () => makeVoiceWaveform("kinn-live-recording", 32),
    [],
  );

  // expo-audio does not consistently expose recorder metering on web.
  // Read actual microphone input with Web Audio while a browser recording is active.
  useEffect(() => {
    if (Platform.OS !== "web" || !chatRecorderState.isRecording) {
      setWebLiveMeter(0.08);
      return;
    }

    let stopped = false;
    let animationFrame = 0;
    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;

    const startMetering = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const AudioContextConstructor = window.AudioContext;
        if (!AudioContextConstructor) return;
        audioContext = new AudioContextConstructor();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);

        const sample = () => {
          if (stopped) return;
          analyser.getByteTimeDomainData(samples);
          let sumSquares = 0;
          for (let i = 0; i < samples.length; i++) {
            const centered = (samples[i] - 128) / 128;
            sumSquares += centered * centered;
          }
          const rms = Math.sqrt(sumSquares / samples.length);
          const normalized = Math.max(0.06, Math.min(1, rms * 11));
          setWebLiveMeter((previous) => previous * 0.28 + normalized * 0.72);
          animationFrame = requestAnimationFrame(sample);
        };
        if (audioContext.state === "suspended") await audioContext.resume();
        sample();
      } catch {
        // Keep the recording usable if browser metering permission/API is unavailable.
      }
    };

    startMetering();
    return () => {
      stopped = true;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      stream?.getTracks().forEach((track) => track.stop());
      if (audioContext && audioContext.state !== "closed") {
        void audioContext.close();
      }
    };
  }, [chatRecorderState.isRecording]);
  const pendingVoicePlayer = useAudioPlayer(pendingVoiceUri ? { uri: pendingVoiceUri } : null);
  const pendingVoicePlayerStatus = useAudioPlayerStatus(pendingVoicePlayer);

  async function handleSendPendingVoice() {
    if (!token || !pendingVoiceUri || isSendingVoice) return;
    setIsSendingVoice(true);
    try {
      // Expo web recordings are WebM; native recordings use the M4A preset.
      // Keep the storage extension and upload MIME type aligned so both browsers
      // and native players can decode the file correctly.
      const voiceExt = Platform.OS === "web" ? "webm" : "m4a";
      const voiceMimeType = voiceExt === "webm" ? "audio/webm" : "audio/mp4";
      const uploadRes = await fetch(`${mobileApiBaseUrl}/api/media/voice-upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ matchId: String(matchId), ext: voiceExt }),
      });
      if (!uploadRes.ok) throw new Error("VOICE_UPLOAD_URL_FAILED");
      const { uploadUrl, path } = await uploadRes.json();
      if (typeof uploadUrl !== "string" || typeof path !== "string") throw new Error("VOICE_UPLOAD_URL_INVALID");

      // Browser recordings are Blob URLs; native recordings are local file://
      // URIs, which must be read through Expo FileSystem before upload.
      let voiceFileBody: Blob | ArrayBuffer;
      if (Platform.OS === "web") {
        const fileResponse = await fetch(pendingVoiceUri);
        if (!fileResponse.ok) throw new Error("VOICE_FILE_READ_FAILED");
        voiceFileBody = await fileResponse.blob();
      } else {
        const base64 = await FileSystem.readAsStringAsync(pendingVoiceUri, {
          encoding: "base64",
        });
        const bytes = Uint8Array.from(
          atob(base64).split("").map((character) => character.charCodeAt(0)),
        );
        voiceFileBody = bytes.buffer as ArrayBuffer;
      }
      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": voiceMimeType },
        body: voiceFileBody,
      });
      if (!putRes.ok) throw new Error("VOICE_UPLOAD_FAILED");

      const messageRes = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          content: t("playground.recordVoice"),
          mediaType: "voice",
          mediaUrl: path,
          replyToId: replyingToMessage?.id ?? null,
        }),
      });
      if (!messageRes.ok) throw new Error("VOICE_MESSAGE_SEND_FAILED");
      pendingVoicePlayer.pause();
      setPendingVoiceUri(null);
      setReplyingToMessage(null);
      refetchMessages();
    } catch (error) {
      Alert.alert(t("errors.generic"), error instanceof Error ? error.message : undefined);
    } finally {
      setIsSendingVoice(false);
    }
  }

  async function handleToggleChatVoiceRecord() {
    if (!token) return;
    if (chatRecorderState.isRecording) {
      try {
        await chatRecorder.stop();
        const uri = chatRecorder.uri;
        if (!uri) throw new Error("VOICE_RECORDING_FILE_MISSING");
        await AudioModule.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        setPendingVoiceUri(uri);
      } catch {
        Alert.alert(t("errors.generic"));
      }
      return;
    }

    try {
      if (pendingVoiceUri) {
        pendingVoicePlayer.pause();
        setPendingVoiceUri(null);
      }
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) return;
      await AudioModule.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await chatRecorder.prepareToRecordAsync();
      chatRecorder.record();
    } catch {}
  }

  useEffect(() => {
    if (!token) return;
    fetch(`${mobileApiBaseUrl}/api/dates/spots`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d)) setDateSpots(d);
      })
      .catch(() => {});
  }, [token]);

  async function handleSendDateInvite(spot: { name: string; area: string }) {
    if (!token) return;
    setDateModalOpen(false);
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/date-invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          spotName: spot.name,
          spotArea: spot.area,
          proposedTime: dateTimeText.trim() || t("dates.timePlaceholder"),
        }),
      });
      if (res.ok) refetchMessages();
    } catch {}
  }

  async function handleRespondDateInvite(inviteId: string, action: "accept" | "decline") {
    if (!token) return;
    try {
      const res = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/date-invite/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ inviteId, action }),
      });
      if (res.ok) refetchMessages();
    } catch {}
  }

  const handleIncomingMessage = useCallback(() => {
    if (!isNearBottom) {
      setShowNewMessagesPill(true);
    }
  }, [isNearBottom]);

  const handleTypingEvent = useCallback((typingUserId: string) => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (!typingUserId || typingUserId === userId) {
      setIsOtherTyping(false);
      return;
    }
    setIsOtherTyping(true);
    // Expire stale typing state even if the peer disconnects before sending stop.
    typingTimerRef.current = setTimeout(() => setIsOtherTyping(false), 3500);
  }, [userId]);

  const { isConnected, sendWsMessage } = useMatchWebSocket(
    String(matchId),
    token,
    userId ?? null,
    handleIncomingMessage,
    handleTypingEvent
  );

  const { data: match, isLoading: matchLoading } = useGetMatch(String(matchId), {
    query: { refetchInterval: 10000 } as any,
  });
  const { data: messages = [], refetch: refetchMessages } = useGetMessages(
    String(matchId),
    {},
    { query: { refetchInterval: 5000 } as any },
  );

  // Acknowledge read receipt on mount
  useEffect(() => {
    if (!token || !matchId) return;
    const apiBaseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");

    fetch(`${apiBaseUrl}/api/matches/${matchId}/read`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }, [matchId, token]);

  useEffect(() => {
    let isMounted = true;
    async function decryptAll() {
      const updates: Record<string, string> = {};
      const failures: Record<string, boolean> = {};
      await Promise.all(messages.filter((m) => m.content && !m.deletedAt && !decryptedMap[m.id] && !decryptionErrors[m.id]).map(async (m) => {
        try {
          updates[m.id] = await decryptMessage(m.content, String(matchId));
        } catch {
          failures[m.id] = true;
        }
      }));
      if (isMounted) {
        if (Object.keys(updates).length) setDecryptedMap((prev) => ({ ...prev, ...updates }));
        if (Object.keys(failures).length) setDecryptionErrors((prev) => ({ ...prev, ...failures }));
      }
    }
    if (messages.length > 0) void decryptAll();
    return () => { isMounted = false; };
  }, [messages, matchId, decryptedMap, decryptionErrors]);

  const { mutate: markPhaseComplete, isPending: isPhasing } = useMarkPhaseComplete({
    mutation: {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      },
    },
  });

  const phase = match?.conversationPhase ?? 1;
  // A mutual match opens a normal conversation immediately.
  const myOpeningMessageSent = false;
  const isOpeningStage = false;

  async function handleSendMessage(textToSend?: string, retryLocalId?: string) {
    const raw = (textToSend ?? content).trim();
    if (!raw) return;

    const apiBaseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");

    // Handle Edit Mode
    if (editingMessage) {
      const msgId = editingMessage.id;
      setEditingMessage(null);
      setContent("");

      try {
        const encrypted = await encryptMessage(raw, String(matchId));
        await fetch(`${apiBaseUrl}/api/messages/${msgId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ content: encrypted }),
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        refetchMessages();
      } catch {
        // non-fatal
      }
      return;
    }

    const currentReply = replyingToMessage;
    setReplyingToMessage(null);

    const localId = retryLocalId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempMsg: OptimisticMessage = {
      id: localId,
      matchId: String(matchId),
      senderId: userId || "me",
      content: raw,
      localPlaintext: raw,
      phase,
      promptKey: null,
      isSystem: false,
      readAt: null,
      replyToId: currentReply?.id ?? null,
      replyTo: currentReply
        ? {
            id: currentReply.id,
            senderId: currentReply.senderId,
            content: decryptedMap[currentReply.id] || currentReply.content,
          }
        : null,
      createdAt: new Date().toISOString(),
      status: "sending",
    };

    if (retryLocalId) {
      setOptimisticMessages((prev) =>
        prev.map((m) => (m.id === retryLocalId ? { ...m, status: "sending" } : m))
      );
    } else {
      setContent("");
      setOptimisticMessages((prev) => [...prev, tempMsg]);
    }

    try {
      const encrypted = await encryptMessage(raw, String(matchId));
      const res = await fetch(`${apiBaseUrl}/api/matches/${matchId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          content: encrypted,
          // Reuse the optimistic message ID for every retry so a timeout cannot
          // create a duplicate if the server saved the first attempt.
          clientMessageId: localId,
          replyToId: currentReply?.id ?? null,
          ...(isOpeningStage ? { promptKey: "opening_message" } : {}),
        }),
      });

      if (!res.ok) {
        let reason = "Message could not be sent. Please try again.";
        try {
          const errorBody = await res.json();
          reason = errorBody?.message || errorBody?.error || reason;
        } catch {
          // Keep the readable fallback when the server response is not JSON.
        }
        throw new Error(reason);
      }

      const savedMessage = await res.json();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      setOptimisticMessages((prev) =>
        prev.map((m) =>
          m.id === localId
            ? { ...m, id: savedMessage.id, status: "sent", replyTo: tempMsg.replyTo }
            : m
        )
      );
      sendWsMessage({ type: "typing_stop", matchId: String(matchId) });
      refetchMessages();
    } catch {
      setOptimisticMessages((prev) =>
        prev.map((m) => (m.id === localId ? { ...m, status: "failed" } : m))
      );
    }
  }

  const handleSendChatAttachment = async () => {
    if (!token || !matchId || isSendingAttachment || chatRecorderState.isRecording) return;
    setIsSendingAttachment(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png", "image/webp", "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (!asset.mimeType || !asset.size || asset.size <= 0 || asset.size > 10 * 1024 * 1024) {
        throw new Error("Choose a supported image or document no larger than 10 MB.");
      }
      let plainBytes: Uint8Array;
      const webFile = (asset as typeof asset & { file?: File }).file;
      if (Platform.OS === "web") {
        if (!webFile) throw new Error("This browser could not read the selected file. Please choose another one.");
        plainBytes = new Uint8Array(await webFile.arrayBuffer());
      } else {
        const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: "base64" });
        plainBytes = Uint8Array.from(atob(base64).split("").map((character) => character.charCodeAt(0)));
      }
      if (!plainBytes.length || plainBytes.length > 10 * 1024 * 1024) {
        throw new Error("Choose a non-empty file no larger than 10 MB.");
      }

      // Encrypt before requesting storage; plaintext is never uploaded.
      const encrypted = await encryptChatAttachment(plainBytes, String(matchId));
      const uploadTarget = await fetch(`${mobileApiBaseUrl}/api/media/chat-attachment/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ matchId: String(matchId), mimeType: asset.mimeType, size: plainBytes.length }),
      });
      const target = await uploadTarget.json().catch(() => ({}));
      if (!uploadTarget.ok || typeof target.uploadUrl !== "string" || typeof target.path !== "string") {
        throw new Error(target.message || "Could not prepare secure file upload.");
      }
      const encryptedBody = encrypted.ciphertext.buffer.slice(
        encrypted.ciphertext.byteOffset,
        encrypted.ciphertext.byteOffset + encrypted.ciphertext.byteLength,
      ) as ArrayBuffer;
      const put = await fetch(target.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream", "x-upsert": "false" },
        body: encryptedBody,
      });
      if (!put.ok) throw new Error("Encrypted file upload failed.");
      const confirm = await fetch(`${mobileApiBaseUrl}/api/media/chat-attachment/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ path: target.path }),
      });
      if (!confirm.ok) throw new Error("The uploaded file could not be verified.");

      const metadata = {
        kind: "attachment",
        name: asset.name.slice(0, 120),
        mimeType: asset.mimeType,
        size: plainBytes.length,
        iv: encrypted.iv,
      };
      const encryptedMetadata = await encryptMessage(JSON.stringify(metadata), String(matchId));
      const message = await fetch(`${mobileApiBaseUrl}/api/matches/${matchId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          content: encryptedMetadata,
          mediaType: "file",
          mediaUrl: target.path,
          replyToId: replyingToMessage?.id ?? null,
          clientMessageId: `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      const result = await message.json().catch(() => ({}));
      if (!message.ok) throw new Error(result.message || "The attachment message could not be sent.");
      setReplyingToMessage(null);
      refetchMessages();
      Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      Alert.alert("KINN", error instanceof Error ? error.message : "The attachment could not be sent.");
    } finally {
      setIsSendingAttachment(false);
    }
  };

  const handleOpenChatAttachment = async (message: MessageItem) => {
    if (!token || !message.mediaUrl) return;
    try {
      const metadata = JSON.parse(decryptedMap[message.id] || "") as {
        kind?: string; name?: string; mimeType?: string; iv?: string;
      };
      if (metadata.kind !== "attachment" || !metadata.iv) throw new Error("Attachment details are not available on this device.");
      const signed = await fetch(`${mobileApiBaseUrl}/api/media/chat-attachment/url?path=${encodeURIComponent(message.mediaUrl)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const signedData = await signed.json().catch(() => ({}));
      if (!signed.ok || typeof signedData.url !== "string") throw new Error("The encrypted attachment could not be opened.");
      const response = await fetch(signedData.url);
      if (!response.ok) throw new Error("The encrypted attachment could not be downloaded.");
      const plain = await decryptChatAttachment(new Uint8Array(await response.arrayBuffer()), metadata.iv, String(matchId));
      const safeName = (metadata.name || "kinn-attachment").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
      if (Platform.OS === "web") {
        const plainBuffer = plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength) as ArrayBuffer;
        const objectUrl = URL.createObjectURL(new Blob([plainBuffer], { type: metadata.mimeType || "application/octet-stream" }));
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = safeName;
        anchor.rel = "noopener";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      } else {
        const localUri = `${FileSystem.cacheDirectory || ""}${Date.now()}-${safeName}`;
        await FileSystem.writeAsStringAsync(localUri, encodeBytesToBase64(plain), { encoding: "base64" });
        await Linking.openURL(localUri);
      }
    } catch (error) {
      Alert.alert("KINN", error instanceof Error ? error.message : "Could not open this attachment.");
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    setActionTargetMessage(null);
    const apiBaseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");

    try {
      await fetch(`${apiBaseUrl}/api/messages/${msgId}`, {
        method: "DELETE",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refetchMessages();
    } catch {}
  };

  const handleSubmitReport = async () => {
    if (!match || !reportReason) return;
    setIsSubmittingReport(true);
    setReportError("");
    const apiBaseUrl =
      process.env.EXPO_PUBLIC_API_URL ??
      process.env.VITE_API_URL ??
      (process.env.EXPO_PUBLIC_DOMAIN
        ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
        : "https://kin-x81d.onrender.com");

    try {
      const response = await fetch(`${apiBaseUrl}/api/reports`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          reportedUserId: match.otherUserId,
          matchId: String(matchId),
          reason: reportReason,
        }),
      });
      if (!response.ok) throw new Error("REPORT_SUBMISSION_FAILED");
      setReportSuccess(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => {
        setReportModalOpen(false);
        setReportReason("");
        setReportSuccess(false);
        setIsSubmittingReport(false);
      }, 1500);
    } catch {
      setReportError(t("chat.reportFailed"));
      setIsSubmittingReport(false);
    }
  };

  // Combined messages
  const combinedMessages = useMemo(() => {
    const serverIds = new Set(messages.map((m) => m.id));
    const pendingOptimistic = optimisticMessages.filter((m) => !serverIds.has(m.id));
    return [
      ...messages.map((m) => ({ ...m, status: "sent" as const })),
      ...pendingOptimistic,
    ];
  }, [messages, optimisticMessages]);

  const listItems: ListItem[] = useMemo(() => {
    if (combinedMessages.length === 0) return [];

    const sorted = [...combinedMessages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const items: ListItem[] = [];
    let lastDateKey = "";

    for (let i = 0; i < sorted.length; i++) {
      const m = sorted[i];
      const dateKey = getDateKey(m.createdAt);

      if (dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        items.push({
          type: "date_divider",
          id: `divider-${dateKey}-${i}`,
          text: formatDateDivider(m.createdAt, t),
        });
      }

      const next = sorted[i + 1];
      const isLastInGroup =
        !next ||
        next.senderId !== m.senderId ||
        Math.abs(new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime()) > 120000 ||
        getDateKey(next.createdAt) !== dateKey;

      items.push({
        type: "message",
        id: m.id,
        message: m,
        isLastInGroup,
        timeText: formatMessageTime(m.createdAt),
      });
    }

    return items.reverse();
  }, [combinedMessages, t]);

  if (matchLoading || !match) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const isMyTurnFirst = isOpeningStage && myOpeningMessageSent;
  const paddingTop = isWeb ? 0 : insets.top;
  const paddingBottom = isWeb ? 34 : insets.bottom;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop,
            paddingBottom: 0,
            height: paddingTop + 52,
            borderBottomColor: colors.border,
            backgroundColor: colors.card,
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <View style={{ marginRight: 10 }}>
          <ProfilePhoto
            url={(match as any).otherUserPrimaryPhoto ?? null}
            size={36}
            borderRadius={18}
          />
        </View>
        <View style={[styles.headerInfo, { minWidth: 0 }]}>
          <View style={styles.headerNameRow}>
            <Text
              style={[styles.headerName, { color: colors.foreground, flexShrink: 1 }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {formatShortName(match.otherUserName)}
            </Text>
            {((match as any).streakCount ?? 0) > 0 && (
              <View style={{ backgroundColor: "rgba(245,158,11,0.18)", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
                <Text style={{ color: "#F59E0B", fontSize: 10, fontFamily: "Inter_700Bold" }}>
                  {t("playground.streakDays", { count: (match as any).streakCount })}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.subHeaderRow}>
            {isOtherTyping ? (
              <View style={styles.typingIndicatorRow}>
                <View style={[styles.typingDot, { backgroundColor: "#34D399" }]} />
                <Text style={[styles.typingText, { color: "#34D399" }]}>
                  {t("chat.typing")}
                </Text>
              </View>
            ) : (match as any).otherUserLastActive &&
              Date.now() - new Date((match as any).otherUserLastActive).getTime() < 15 * 60 * 1000 ? (
              <Text style={{ color: "#34D399", fontSize: 11, fontFamily: "Inter_600SemiBold" }}>
                🟢 {t("chatMenu.online")}
              </Text>
            ) : (
              <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: "Inter_400Regular" }}>
                {t("chatMenu.activeRecently")}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.headerActionsRow}>
          {liveEta && (
            <View style={{ backgroundColor: "rgba(56,189,248,0.16)", borderColor: "rgba(56,189,248,0.4)", borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 }}>
              <Text style={{ color: "#38BDF8", fontSize: 10, fontFamily: "Inter_700Bold" }}>
                📍 {liveEta.distanceMeters}m
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={[styles.headerIconBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            onPress={() => router.push(`/call/${matchId}` as any)}
            accessibilityLabel="Start a video call"
            accessibilityRole="button"
          >
            <Feather name="video" size={17} color={colors.foreground} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.headerIconBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            onPress={() => router.push(`/call/${matchId}?callType=audio` as any)}
            accessibilityLabel="Start a voice call"
            accessibilityRole="button"
          >
            <Feather name="phone" size={16} color={colors.foreground} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.headerIconBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            onPress={() => setChatMenuOpen(true)}
            accessibilityLabel={t("chatMenu.menu")}
            accessibilityRole="button"
          >
            <Feather name="menu" size={18} color={colors.foreground} />
          </TouchableOpacity>
        </View>
      </View>

      {!isConnected && (
        <View style={[styles.reconnectingBar, { backgroundColor: colors.secondary, borderBottomColor: colors.border }]}>
          <ActivityIndicator size="small" color={colors.primary} style={{ transform: [{ scale: 0.7 }] }} />
          <Text style={[styles.reconnectingText, { color: colors.mutedForeground }]}>
            {t("matches.reconnecting")}
          </Text>
        </View>
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={{ flex: 1, position: "relative" }}>
          <FlatList
            ref={flatRef}
            data={listItems}
            inverted
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}
            showsVerticalScrollIndicator={false}
            onScroll={(e) => {
              const offsetY = e.nativeEvent.contentOffset.y;
              const near = offsetY < 120;
              setIsNearBottom(near);
              if (near) setShowNewMessagesPill(false);
            }}
            scrollEventThrottle={16}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Feather name="message-circle" size={40} color={colors.mutedForeground} />
                <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                  {t("matches.noMessages")}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              if (item.type === "date_divider") {
                return (
                  <View style={styles.dateDividerRow}>
                    <View style={[styles.dateDividerPill, { backgroundColor: colors.secondary }]}>
                      <Text style={[styles.dateDividerText, { color: colors.mutedForeground }]}>
                        {item.text}
                      </Text>
                    </View>
                  </View>
                );
              }

              const isMe = item.message.senderId === userId || item.message.senderId === "me";
              const isDeleted = Boolean(item.message.deletedAt);
              const textContent = isDeleted
                ? t("chat.deletedMessage")
                : item.message.localPlaintext ?? getReadableMessageText(item.message);
              const attachmentMeta = item.message.mediaType === "file" && decryptedMap[item.message.id]
                ? (() => {
                    try {
                      const parsed = JSON.parse(decryptedMap[item.message.id]);
                      return parsed?.kind === "attachment" ? parsed as { name?: string; mimeType?: string; size?: number } : null;
                    } catch { return null; }
                  })()
                : null;

              return (
                <View style={[styles.messageRow, { marginBottom: item.isLastInGroup ? 8 : 2 }]}>
                  <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: isMe ? "flex-end" : "flex-start", gap: 8 }}>
                    {!isMe && (
                      <View style={{ width: 32, height: 32, justifyContent: "center", alignItems: "center" }}>
                        {item.isLastInGroup && (
                          <ProfilePhoto
                            url={match?.otherUserPrimaryPhoto ?? null}
                            size={32}
                            borderRadius={16}
                          />
                        )}
                      </View>
                    )}
                  <TouchableOpacity
                    onLongPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      setActionTargetMessage(item.message);
                    }}
                    activeOpacity={0.88}
                    style={[
                      styles.bubble,
                      isMe
                        ? [styles.bubbleMe, { backgroundColor: colors.primary }]
                        : [styles.bubbleThem, { backgroundColor: colors.card, borderColor: colors.border }],
                      isDeleted && styles.bubbleDeleted,
                    ]}
                  >
                    {!isDeleted && item.message.replyTo && (
                      <View
                        style={[
                          styles.quotedBubble,
                          {
                            borderLeftColor: isMe ? colors.primaryForeground : colors.primary,
                            backgroundColor: isMe ? "rgba(0,0,0,0.18)" : colors.secondary,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.quotedSender,
                            { color: isMe ? colors.primaryForeground : colors.primary },
                          ]}
                        >
                          {item.message.replyTo.senderId === userId
                            ? t("chat.replyingTo")
                            : t("chat.reply")}
                        </Text>
                        <Text
                          style={[
                            styles.quotedText,
                            { color: isMe ? colors.primaryForeground : colors.foreground },
                          ]}
                          numberOfLines={1}
                        >
                          {!item.message.replyTo.content
                            ? t("chat.deletedMessage")
                            : item.message.replyTo.mediaType === "voice"
                              ? "🎤 Voice message"
                              : item.message.replyTo.mediaType === "file"
                                ? "📎 File attachment"
                                : item.message.replyTo.id
                                ? getReadableMessageText({ id: item.message.replyTo.id, content: item.message.replyTo.content })
                                : item.message.replyTo.content}
                        </Text>
                      </View>
                    )}

                    {item.message.mediaType === "gift" ? (
                      <View style={{ alignItems: "center", paddingVertical: 6, paddingHorizontal: 8 }}>
                        <Text style={{ fontSize: 32 }}>
                          {item.message.mediaUrl === "crown" ? "👑" : item.message.mediaUrl === "champagne" ? "🥂" : "🌹"}
                        </Text>
                        <Text style={[styles.bubbleText, { color: isMe ? colors.primaryForeground : colors.foreground, fontWeight: "700", marginTop: 4 }]}>
                          {textContent}
                        </Text>
                      </View>
                    ) : item.message.mediaType === "voice" && item.message.mediaUrl ? (
                      <MatchVoicePlayer path={item.message.mediaUrl} colors={colors} token={token} />
                    ) : item.message.mediaType === "file" ? (
                      attachmentMeta ? (
                        <TouchableOpacity
                          onPress={() => void handleOpenChatAttachment(item.message)}
                          accessibilityRole="button"
                          accessibilityLabel={`Download ${attachmentMeta.name || "encrypted attachment"}`}
                          style={{ flexDirection: "row", alignItems: "center", gap: 9, minWidth: 190, paddingVertical: 5 }}
                        >
                          <Feather name="file" size={20} color={isMe ? colors.primaryForeground : colors.primary} />
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={{ color: isMe ? colors.primaryForeground : colors.foreground, fontSize: 12, fontFamily: "Inter_700Bold" }}>
                              {attachmentMeta.name || "Encrypted attachment"}
                            </Text>
                            <Text style={{ color: isMe ? colors.primaryForeground : colors.mutedForeground, fontSize: 10, marginTop: 2 }}>
                              End-to-end encrypted · Tap to download
                            </Text>
                          </View>
                          <Feather name="download" size={14} color={isMe ? colors.primaryForeground : colors.primary} />
                        </TouchableOpacity>
                      ) : (
                        <Text style={[styles.bubbleText, { color: isMe ? colors.primaryForeground : colors.foreground }]}>
                          Encrypted attachment
                        </Text>
                      )
                    ) : item.message.mediaType === "date_invite" && item.message.gameData ? (
                      (() => {
                        const status = item.message.gameData.answers?.status || "pending";
                        const inviteId = item.message.gameData.answers?.inviteId || item.message.mediaUrl || "";
                        return (
                          <View style={{ gap: 6, minWidth: 200 }}>
                            <Text style={{ color: "#38BDF8", fontSize: 11, fontFamily: "Inter_700Bold" }}>
                              📍 {t("dates.title")}
                            </Text>
                            <Text style={[styles.bubbleText, { color: isMe ? colors.primaryForeground : colors.foreground }]}>
                              {item.message.gameData.question}
                            </Text>
                            {status === "pending" && !isMe ? (
                              <View style={{ flexDirection: "row", gap: 6, paddingTop: 4 }}>
                                <TouchableOpacity
                                  onPress={() => handleRespondDateInvite(inviteId, "accept")}
                                  style={{ flex: 1, backgroundColor: "#3FB950", paddingVertical: 6, borderRadius: 8, alignItems: "center" }}
                                >
                                  <Text style={{ color: "#0D1117", fontSize: 11, fontFamily: "Inter_700Bold" }}>{t("dates.accept")}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => handleRespondDateInvite(inviteId, "decline")}
                                  style={{ backgroundColor: colors.secondary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                                >
                                  <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: "Inter_700Bold" }}>{t("dates.decline")}</Text>
                                </TouchableOpacity>
                              </View>
                            ) : (
                              <View style={{ gap: 6 }}>
                                <Text style={{ color: status === "accepted" ? "#3FB950" : colors.mutedForeground, fontSize: 11, fontFamily: "Inter_700Bold" }}>
                                  {status === "accepted" ? t("dates.accepted") : status === "declined" ? t("dates.declined") : "..."}
                                </Text>
                                {status === "accepted" && (
                                  <TouchableOpacity
                                    onPress={() => {
                                      Share.share({
                                        message: t("safety.shareDateText", {
                                          name: match?.otherUserName || "kinn Member",
                                          spot: item.message.gameData?.question || "",
                                          time: "",
                                          link: `https://kinn.ink/p/${match?.otherUserId || ""}`,
                                        }),
                                      }).catch(() => {});
                                    }}
                                    style={{ backgroundColor: "rgba(56,189,248,0.18)", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 }}
                                  >
                                    <Text style={{ color: "#38BDF8", fontSize: 10, fontFamily: "Inter_700Bold" }}>
                                      {t("safety.shareDateBestie")}
                                    </Text>
                                  </TouchableOpacity>
                                )}
                              </View>
                            )}
                          </View>
                        );
                      })()
                    ) : item.message.mediaType === "game_prompt" && item.message.gameData ? (
                      (() => {
                        const answers = item.message.gameData.answers || {};
                        const myAns = userId ? answers[userId] : undefined;
                        const otherAns = match?.otherUserId
                          ? answers[match.otherUserId]
                          : Object.entries(answers).find(([k]) => k !== userId)?.[1];
                        const bothAnswered = Boolean(myAns && otherAns);
                        return (
                          <View style={{ gap: 6, minWidth: 200 }}>
                            <Text style={{ color: "#C9A84C", fontSize: 11, fontFamily: "Inter_700Bold" }}>
                              🎲 {t("playground.questionGame")}
                            </Text>
                            <Text style={[styles.bubbleText, { color: isMe ? colors.primaryForeground : colors.foreground, opacity: bothAnswered ? 1 : 0.25 }]}>
                              {bothAnswered ? item.message.gameData.question : "••••••••••••••"}
                            </Text>
                            {bothAnswered ? (
                              <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)", paddingTop: 6 }}>
                                <Text style={{ color: "#38BDF8", fontSize: 12 }}>You: {myAns}</Text>
                                <Text style={{ color: "#C9A84C", fontSize: 12 }}>{match?.otherUserName?.split(" ")[0] || "Match"}: {otherAns}</Text>
                              </View>
                            ) : myAns ? (
                              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{t("playground.waitingPartnerAnswer")}</Text>
                            ) : (
                              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                                <TextInput
                                  value={gameAnswersDraft[item.message.id] || ""}
                                  onChangeText={(txt) => setGameAnswersDraft((prev) => ({ ...prev, [item.message.id]: txt }))}
                                  placeholder={t("playground.yourAnswer")}
                                  placeholderTextColor={colors.mutedForeground}
                                  style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, color: colors.foreground, fontSize: 12 }}
                                />
                                <TouchableOpacity
                                  onPress={() => handleSubmitGameAnswer(item.message.id)}
                                  style={{ backgroundColor: "#C9A84C", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                                >
                                  <Text style={{ color: "#0D1117", fontSize: 11, fontFamily: "Inter_700Bold" }}>{t("playground.submitAnswer")}</Text>
                                </TouchableOpacity>
                              </View>
                            )}
                          </View>
                        );
                      })()
                    ) : (
                      <Text
                        style={[
                          styles.bubbleText,
                          { color: isMe ? colors.primaryForeground : colors.foreground },
                          isDeleted && styles.bubbleTextDeleted,
                        ]}
                      >
                        {textContent}
                      </Text>
                    )}
                  </TouchableOpacity>
                  </View>

                  {!isDeleted && !item.message.isSystem && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, alignSelf: isMe ? "flex-end" : "flex-start", marginLeft: isMe ? 0 : 40, marginTop: 3, marginBottom: 2 }}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={t("chat.reply")}
                        onPress={() => {
                          setEditingMessage(null);
                          setReplyingToMessage(item.message);
                          inputRef.current?.focus();
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 5 }}
                      >
                        <Feather name="corner-up-left" size={13} color={colors.mutedForeground} />
                        <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: "Inter_600SemiBold" }}>
                          {t("chat.reply")}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel="Add emoji reaction"
                        onPress={() => setActionTargetMessage(item.message)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 5 }}
                      >
                        <Feather name="smile" size={14} color={colors.mutedForeground} />
                        <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: "Inter_600SemiBold" }}>
                          React
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {item.message.reactions && Object.keys(item.message.reactions).length > 0 && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 4, alignSelf: isMe ? "flex-end" : "flex-start", marginLeft: isMe ? 0 : 40 }}>
                      {Object.entries(item.message.reactions as Record<string, string[]>).map(([emoji, users]) => (
                        <TouchableOpacity
                          key={emoji}
                          onPress={() => handleToggleReaction(item.message.id, emoji)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 3,
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 999,
                            backgroundColor: userId && users.includes(userId) ? "rgba(37,99,235,0.25)" : colors.card,
                            borderWidth: 1,
                            borderColor: userId && users.includes(userId) ? colors.primary : colors.border,
                          }}
                        >
                          <Text style={{ fontSize: 12 }}>{emoji}</Text>
                          {users.length > 1 && <Text style={{ fontSize: 10, color: colors.foreground }}>{users.length}</Text>}
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {item.isLastInGroup && (
                    <View style={[styles.metaRow, isMe ? styles.metaRowMe : [styles.metaRowThem, { marginLeft: 40 }]]}>
                      <Text style={[styles.timeText, { color: colors.mutedForeground }]}>
                        {item.timeText}
                      </Text>
                      {item.message.editedAt && !isDeleted && (
                        <Text style={[styles.editedIndicator, { color: colors.mutedForeground }]}>
                          ({t("chat.edited")})
                        </Text>
                      )}
                      {isMe && (
                        <TouchableOpacity onPress={handlePeekReadReceipt} style={styles.statusIconWrap} activeOpacity={0.7}>
                          <MessageTicks
                            status={item.message.status}
                            deliveredAt={item.message.deliveredAt}
                            readAt={item.message.readAt || unlockedReadTimes[item.message.id]}
                            onRetry={() =>
                              handleSendMessage(
                                item.message.localPlaintext || item.message.content,
                                item.message.id
                              )
                            }
                          />
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              );
            }}
          />

          {showNewMessagesPill && (
            <TouchableOpacity
              style={[styles.newMessagesPill, { backgroundColor: colors.primary }]}
              onPress={() => {
                flatRef.current?.scrollToOffset({ offset: 0, animated: true });
                setShowNewMessagesPill(false);
              }}
              activeOpacity={0.85}
            >
              <Feather name="arrow-down" size={14} color={colors.primaryForeground} />
              <Text style={[styles.newMessagesPillText, { color: colors.primaryForeground }]}>
                {t("matches.newMessages")}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Replying Banner */}
        {replyingToMessage && (
          <View
            style={[
              styles.inputBanner,
              { backgroundColor: colors.card, borderLeftColor: colors.primary, borderColor: colors.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.inputBannerTitle, { color: colors.primary }]}>
                {t("chat.replyingTo")}
              </Text>
              <Text style={[styles.inputBannerSubtitle, { color: colors.mutedForeground }]} numberOfLines={1}>
                {replyingToMessage.mediaType === "voice" ? "🎤 Voice message" : getReadableMessageText(replyingToMessage)}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyingToMessage(null)} style={styles.bannerCloseBtn}>
              <Feather name="x" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>
        )}
        {/* Editing Banner */}
        {editingMessage && (
          <View
            style={[
              styles.inputBanner,
              { backgroundColor: colors.card, borderLeftColor: colors.accent, borderColor: colors.border },
            ]}
          >
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Feather name="edit-2" size={14} color={colors.accent} />
              <Text style={[styles.inputBannerTitle, { color: colors.accent }]}>
                {t("chat.editing")}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setEditingMessage(null);
                setContent("");
              }}
              style={styles.bannerCloseBtn}
            >
              <Feather name="x" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>
        )}

        {/* Two-sided opening message guidance */}
        {isOpeningStage && !myOpeningMessageSent && (
          <View style={{ marginHorizontal: 14, marginBottom: 8, padding: 12, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold", fontSize: 12, marginBottom: 3 }}>
              {messages.length === 0 ? t("matches.startConversation") : t("matches.yourTurnToOpen")}
            </Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 16 }}>
              {messages.length === 0 ? t("matches.openingMessageHint") : t("matches.openingReplyHint")}
            </Text>
          </View>
        )}

        {/* Icebreaker Roulette when no messages */}
        {messages.length === 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 12, paddingBottom: 8 }}>
            {[t("playground.icebreaker1"), t("playground.icebreaker2"), t("playground.icebreaker3")].map((prompt) => (
              <TouchableOpacity
                key={prompt}
                onPress={() => handleSendMessage(prompt)}
                style={{ backgroundColor: colors.card, borderColor: colors.primary, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 }}
              >
                <Text style={{ color: colors.foreground, fontSize: 12 }}>{prompt}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {pendingVoiceUri && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 12, marginBottom: 8, padding: 10, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
            <TouchableOpacity
              onPress={() => {
                if (pendingVoicePlayerStatus.playing) {
                  pendingVoicePlayer.pause();
                  if (activeMatchVoicePlayer === pendingVoicePlayer) activeMatchVoicePlayer = null;
                } else {
                  if (activeMatchVoicePlayer && activeMatchVoicePlayer !== pendingVoicePlayer) {
                    activeMatchVoicePlayer.pause();
                  }
                  activeMatchVoicePlayer = pendingVoicePlayer;
                  AudioModule.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).then(() => {
                    pendingVoicePlayer.seekTo(0);
                    pendingVoicePlayer.play();
                  }).catch(() => {
                    if (activeMatchVoicePlayer === pendingVoicePlayer) activeMatchVoicePlayer = null;
                    Alert.alert(t("errors.generic"));
                  });
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={pendingVoicePlayerStatus.playing ? "Pause voice recording" : "Play voice recording"}
              style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondary }}
            >
              <Feather name={pendingVoicePlayerStatus.playing ? "pause" : "play"} size={17} color={colors.primary} />
            </TouchableOpacity>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: colors.foreground, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>Voice message ready</Text>
              <View style={{ flexDirection: "row", alignItems: "center", height: 22, gap: 2 }}>
                {makeVoiceWaveform(pendingVoiceUri, 28).map((height, index) => (
                  <View key={index} style={{ width: 2, height, borderRadius: 2, backgroundColor: pendingVoicePlayerStatus.playing && index / 28 <= (pendingVoicePlayerStatus.duration ? pendingVoicePlayerStatus.currentTime / pendingVoicePlayerStatus.duration : 0) ? colors.primary : colors.mutedForeground, opacity: 0.8 }} />
                ))}
              </View>
              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>Play to review before sending</Text>
            </View>
            <TouchableOpacity onPress={handleSendPendingVoice} disabled={isSendingVoice} accessibilityRole="button" accessibilityLabel="Send voice message" style={{ padding: 9, borderRadius: 18, backgroundColor: colors.primary, opacity: isSendingVoice ? 0.5 : 1 }}>
              {isSendingVoice ? <ActivityIndicator size="small" color={colors.primaryForeground} /> : <Feather name="send" size={16} color={colors.primaryForeground} />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { pendingVoicePlayer.pause(); if (activeMatchVoicePlayer === pendingVoicePlayer) activeMatchVoicePlayer = null; setPendingVoiceUri(null); }} disabled={isSendingVoice} accessibilityRole="button" accessibilityLabel="Discard voice recording" style={{ padding: 7 }}>
              <Feather name="x" size={17} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>
        )}

        <View
          style={[
            styles.inputBar,
            {
              borderTopColor: colors.border,
              backgroundColor: colors.card,
              paddingBottom: paddingBottom + 8,
            },
          ]}
        >
          {match?.expiresAt && new Date(match.expiresAt).getTime() < Date.now() && !(match as any)?.isRevived ? (
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ color: "#EF4444", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
                {t("playground.matchExpired")}
              </Text>
              <TouchableOpacity
                onPress={handleReviveMatch}
                style={{ backgroundColor: "#C9A84C", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999 }}
              >
                <Text style={{ color: "#0D1117", fontSize: 12, fontFamily: "Inter_700Bold" }}>
                  {t("playground.reviveMatch")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : isMyTurnFirst ? (
            <View style={styles.waitRow}>
              <Feather name="clock" size={16} color={colors.mutedForeground} />
              <Text style={[styles.waitText, { color: colors.mutedForeground }]}>
                {t("matches.waitingOpeningReply", { name: match.otherUserName?.split(" ")[0] || "your match" })}
              </Text>
            </View>
          ) : (
            <>
              <TouchableOpacity
                disabled={wingmanLoading}
                onPress={async () => {
                  if (!token || !matchId || wingmanLoading) return;
                  setWingmanLoading(true);
                  const baseUrl =
                    process.env.EXPO_PUBLIC_API_URL ??
                    process.env.VITE_API_URL ??
                    (process.env.EXPO_PUBLIC_DOMAIN
                      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
                      : "https://kin-x81d.onrender.com");
                  try {
                    const lastMsg = messages[messages.length - 1]?.content || "";
                    const res = await fetch(`${baseUrl}/api/ai/wingman`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                      body: JSON.stringify({
                        matchId: String(matchId),
                        partnerName: match.otherUserName,
                        lastMessage: lastMsg,
                        language: getCurrentLanguage(),
                      }),
                    });
                    if (res.ok) {
                      const data = await res.json();
                      if (data?.suggestion) {
                        setContent(data.suggestion);
                        Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Light);
                      }
                    }
                  } catch {}
                  setWingmanLoading(false);
                }}
                accessibilityLabel={t("chatMenu.wingman")}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: colors.background,
                  borderWidth: 1,
                  borderColor: colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: wingmanLoading ? 0.5 : 1,
                }}
              >
                {wingmanLoading ? (
                  <ActivityIndicator size="small" color="#A855F7" />
                ) : (
                  <Text style={{ fontSize: 15 }}>🪄</Text>
                )}
              </TouchableOpacity>
              {chatRecorderState.isRecording ? (
                <View style={{ flex: 1, minHeight: 52, borderRadius: 20, borderWidth: 1, borderColor: "#EF4444", backgroundColor: colors.background, paddingHorizontal: 12, paddingVertical: 8, justifyContent: "center", gap: 5 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#EF4444" }} />
                    <Text style={{ color: "#EF4444", fontFamily: "Inter_700Bold", fontSize: 12 }}>Recording voice message</Text>
                    <Text style={{ color: colors.foreground, fontVariant: ["tabular-nums"], fontSize: 11 }}>{formatVoiceTime(chatRecorderState.durationMillis || 0)}</Text>
                  </View>
                  <View style={{ height: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                    {recordingWaveform.map((height, index) => {
                      const variation = 0.45 + 0.55 * Math.abs(Math.sin(index * 1.37 + liveMeter * 8));
                      const barHeight = Math.max(3, height * liveMeter * variation);
                      return <View key={index} style={{ flex: 1, height: barHeight, borderRadius: 3, backgroundColor: "#EAB308", opacity: 0.45 + liveMeter * 0.55 }} />;
                    })}
                  </View>
                </View>
              ) : (
              <TextInput
                ref={inputRef}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.background,
                    color: colors.foreground,
                    borderColor: colors.border,
                  },
                ]}
                placeholder={isOpeningStage ? t("matches.openingMessagePlaceholder") : t("matches.typeMessage")}
                placeholderTextColor={colors.mutedForeground}
                value={content}
                onChangeText={(text) => {
                  setContent(text);
                  if (!text.trim()) {
                    sendWsMessage({ type: "typing_stop", matchId: String(matchId) });
                    return;
                  }
                  const now = Date.now();
                  if (now - lastTypingSentRef.current > 1500) {
                    lastTypingSentRef.current = now;
                    sendWsMessage({ type: "typing", matchId: String(matchId) });
                  }
                }}
                onBlur={() => sendWsMessage({ type: "typing_stop", matchId: String(matchId) })}
                multiline
                maxLength={1000}
                blurOnSubmit={false}
                returnKeyType="default"
              />
              )}
              <TouchableOpacity
                onPress={() => void handleSendChatAttachment()}
                disabled={isSendingAttachment || chatRecorderState.isRecording}
                accessibilityRole="button"
                accessibilityLabel="Attach an encrypted file"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: colors.background,
                  borderWidth: 1,
                  borderColor: colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: isSendingAttachment || chatRecorderState.isRecording ? 0.45 : 1,
                }}
              >
                {isSendingAttachment ? <ActivityIndicator size="small" color={colors.primary} /> : <Feather name="paperclip" size={16} color={colors.primary} />}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleToggleChatVoiceRecord}
                accessibilityRole="button"
                accessibilityLabel={chatRecorderState.isRecording ? "Stop voice recording" : "Record voice message"}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: chatRecorderState.isRecording ? "rgba(239,68,68,0.2)" : colors.background,
                  borderWidth: 1,
                  borderColor: chatRecorderState.isRecording ? "#EF4444" : colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name={chatRecorderState.isRecording ? "square" : "mic"} size={16} color={chatRecorderState.isRecording ? "#EF4444" : "#38BDF8"} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.sendBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: !content.trim() ? 0.4 : 1,
                  },
                ]}
                onPress={() => handleSendMessage()}
                disabled={!content.trim()}
                activeOpacity={0.85}
              >
                <Feather name="send" size={18} color={colors.primaryForeground} />
              </TouchableOpacity>
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Chat Hamburger Drawer */}
      <Modal
        visible={chatMenuOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setChatMenuOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setChatMenuOpen(false)}
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              paddingBottom: Math.max(insets.bottom + 16, 28),
              borderTopWidth: 1,
              borderColor: colors.border,
              gap: 14,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: "Fraunces_700Bold", fontSize: 18, color: colors.foreground }}>
                {t("chatMenu.menu")}
              </Text>
              <TouchableOpacity onPress={() => setChatMenuOpen(false)} style={{ padding: 4 }}>
                <Feather name="x" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => {
                setChatMenuOpen(false);
                router.push("/(tabs)/serious");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary }}
            >
              <Feather name="heart" size={18} color={colors.accent} />
              <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t("marriage.title")}
              </Text>
            </TouchableOpacity>

            {/* Dates & Connection */}
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 11, fontFamily: "Inter_700Bold", color: colors.mutedForeground, textTransform: "uppercase" }}>
                {t("chatMenu.dates")}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  setDateModalOpen(true);
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary }}
              >
                <Feather name="map-pin" size={18} color="#38BDF8" />
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {t("dates.title")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  if (liveLocationActive) {
                    handleStopLiveLocation();
                  } else {
                    handleShareLiveLocation();
                  }
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary }}
              >
                <Feather name="navigation" size={18} color={liveLocationActive ? "#3FB950" : "#38BDF8"} />
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {liveLocationActive ? `${t("location.sharingActive")} · ${t("location.stopSharing")}` : t("location.shareLive")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  if (!isPhasing && !match.myPhaseComplete) {
                    markPhaseComplete({ matchId: String(matchId) });
                  }
                }}
                disabled={isPhasing || match.myPhaseComplete}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary, opacity: match.myPhaseComplete ? 0.6 : 1 }}
              >
                <Feather name={match.myPhaseComplete ? "check-circle" : "check"} size={18} color={colors.accent} />
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {match.myPhaseComplete ? t("matches.phaseCompleted") : t("matches.completePhase")}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Games & Flirting */}
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 11, fontFamily: "Inter_700Bold", color: colors.mutedForeground, textTransform: "uppercase" }}>
                {t("chatMenu.games")}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  handleSendGamePrompt();
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary }}
              >
                <Text style={{ fontSize: 16 }}>🎲</Text>
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {t("playground.questionGame")}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Safety & Controls */}
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 11, fontFamily: "Inter_700Bold", color: colors.mutedForeground, textTransform: "uppercase" }}>
                {t("chatMenu.safety")}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  const text = t("safety.shareDateText", {
                    name: match.otherUserName || "",
                    spot: t("safety.agreedMeetingPlace"),
                    time: dateTimeText,
                    link: `https://kinn.ink/p/${match.otherUserId || match.id}`,
                  });
                  Share.share({ message: text }).catch(() => {});
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary }}
              >
                <Feather name="shield" size={18} color="#38BDF8" />
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {t("safety.shareDateBestie")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  handleTriggerSos();
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: "rgba(255,107,107,0.14)", borderWidth: 1, borderColor: "rgba(255,107,107,0.35)" }}
              >
                <Feather name="alert-triangle" size={18} color="#FF6B6B" />
                <Text style={{ color: "#FF6B6B", fontSize: 14, fontFamily: "Inter_700Bold" }}>
                  {t("location.sos")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setChatMenuOpen(false);
                  setReportReason("");
                  setReportError("");
                  setReportSuccess(false);
                  setReportModalOpen(true);
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.secondary }}
              >
                <Feather name="flag" size={18} color={colors.mutedForeground} />
                <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {t("chat.report")}
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Message Context Action Modal */}
      <Modal
        visible={!!actionTargetMessage}
        transparent
        animationType="fade"
        onRequestClose={() => setActionTargetMessage(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setActionTargetMessage(null)}
        >
          <View style={[styles.actionSheetContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Quick Emoji Reaction Bar */}
            <View style={{ flexDirection: "row", justifyContent: "space-around", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              {["👍", "❤️", "😂", "😮", "😢", "🔥", "🙌", "👏"].map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => {
                    const target = actionTargetMessage;
                    setActionTargetMessage(null);
                    if (target) handleToggleReaction(target.id, emoji);
                  }}
                >
                  <Text style={{ fontSize: 24 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* Copy message. Native Android exposes Copy in the system share sheet. */}
            {!actionTargetMessage?.deletedAt && (
              <TouchableOpacity
                style={[styles.actionSheetBtn, { borderBottomColor: colors.border }]}
                onPress={async () => {
                  const target = actionTargetMessage;
                  setActionTargetMessage(null);
                  if (!target) return;
                  const messageText = getReadableMessageText(target);
                  try {
                    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(messageText);
                      Alert.alert(t("chat.copied") || "Copied", t("chat.messageCopied") || "Message copied to clipboard.");
                    } else {
                      await Share.share({ message: messageText });
                    }
                  } catch {
                    Alert.alert(t("errors.generic"));
                  }
                }}
              >
                <Feather name="copy" size={18} color={colors.primary} />
                <Text style={[styles.actionSheetText, { color: colors.foreground }]}>{t("chat.copy") || "Copy"}</Text>
              </TouchableOpacity>
            )}

            {/* Reply */}
            <TouchableOpacity
              style={[styles.actionSheetBtn, { borderBottomColor: colors.border }]}
              onPress={() => {
                const target = actionTargetMessage;
                setActionTargetMessage(null);
                if (target) {
                  setEditingMessage(null);
                  setReplyingToMessage(target);
                  inputRef.current?.focus();
                }
              }}
            >
              <Feather name="corner-up-left" size={18} color={colors.primary} />
              <Text style={[styles.actionSheetText, { color: colors.foreground }]}>{t("chat.reply")}</Text>
            </TouchableOpacity>
            {/* Edit (if own, not deleted, within 15 min) */}
            {actionTargetMessage &&
              (actionTargetMessage.senderId === userId || actionTargetMessage.senderId === "me") &&
              !actionTargetMessage.deletedAt &&
              Date.now() - new Date(actionTargetMessage.createdAt).getTime() <= 15 * 60 * 1000 && (
                <TouchableOpacity
                  style={[styles.actionSheetBtn, { borderBottomColor: colors.border }]}
                  onPress={() => {
                    const target = actionTargetMessage;
                    setActionTargetMessage(null);
                    if (target) {
                      setReplyingToMessage(null);
                      setEditingMessage(target);
                      setContent(getReadableMessageText(target));
                      inputRef.current?.focus();
                    }
                  }}
                >
                  <Feather name="edit-2" size={18} color={colors.accent} />
                  <Text style={[styles.actionSheetText, { color: colors.foreground }]}>{t("chat.edit")}</Text>
                </TouchableOpacity>
              )}

            {/* Delete (if own, not deleted) */}
            {actionTargetMessage &&
              (actionTargetMessage.senderId === userId || actionTargetMessage.senderId === "me") &&
              !actionTargetMessage.deletedAt && (
                <TouchableOpacity
                  style={[styles.actionSheetBtn, { borderBottomColor: colors.border }]}
                  onPress={() => {
                    if (actionTargetMessage) handleDeleteMessage(actionTargetMessage.id);
                  }}
                >
                  <Feather name="trash-2" size={18} color="#EF4444" />
                  <Text style={[styles.actionSheetText, { color: "#EF4444" }]}>{t("chat.delete")}</Text>
                </TouchableOpacity>
              )}

            {/* Report */}
            <TouchableOpacity
              style={[styles.actionSheetBtn, { borderBottomColor: colors.border }]}
              onPress={() => {
                setActionTargetMessage(null);
                setReportReason("");
                setReportError("");
                setReportSuccess(false);
                setReportModalOpen(true);
              }}
            >
              <Feather name="flag" size={18} color="#EF4444" />
              <Text style={[styles.actionSheetText, { color: "#EF4444" }]}>{t("chat.report")}</Text>
            </TouchableOpacity>

            {/* Cancel */}
            <TouchableOpacity
              style={styles.actionSheetBtn}
              onPress={() => setActionTargetMessage(null)}
            >
              <Feather name="x" size={18} color={colors.mutedForeground} />
              <Text style={[styles.actionSheetText, { color: colors.mutedForeground }]}>{t("chat.cancel")}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Date Spot Picker Modal */}
      <Modal
        visible={dateModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDateModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.reportCard, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
            <View style={styles.reportHeader}>
              <Text style={[styles.reportTitle, { color: colors.foreground }]}>📍 {t("dates.title")}</Text>
              <TouchableOpacity onPress={() => setDateModalOpen(false)}>
                <Feather name="x" size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={dateTimeText}
              onChangeText={setDateTimeText}
              placeholder={t("dates.timePlaceholder")}
              placeholderTextColor={colors.mutedForeground}
              style={{
                backgroundColor: colors.background,
                color: colors.foreground,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
                fontSize: 13,
              }}
            />
            {dateSpots.map((spot) => (
              <TouchableOpacity
                key={spot.id}
                onPress={() => handleSendDateInvite(spot)}
                style={{
                  backgroundColor: colors.secondary,
                  padding: 12,
                  borderRadius: 12,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <View>
                  <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_700Bold" }}>
                    {spot.emoji} {spot.name}
                  </Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{spot.area}</Text>
                </View>
                <Text style={{ color: "#38BDF8", fontSize: 12, fontFamily: "Inter_700Bold" }}>
                  {t("dates.sendInvite")}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>

      {/* Report Reason Modal */}
      <Modal
        visible={reportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.reportCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.reportHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Feather name="flag" size={18} color="#EF4444" />
                <Text style={[styles.reportTitle, { color: colors.foreground }]}>{t("chat.report")}</Text>
              </View>
              <TouchableOpacity onPress={() => setReportModalOpen(false)}>
                <Feather name="x" size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>

            {reportSuccess ? (
              <View style={styles.reportSuccessBox}>
                <Feather name="check-circle" size={32} color="#22C55E" />
                <Text style={[styles.reportSuccessText, { color: colors.foreground }]}>
                  {t("chat.reportSubmitted")}
                </Text>
              </View>
            ) : (
              <>
                <Text style={[styles.reportSubtitle, { color: colors.mutedForeground }]}>
                  {t("chat.selectReason")}
                </Text>

                <View style={styles.reasonList}>
                  {(["harassment", "wrong_intent", "fake_profile", "other"] as const).map((r) => {
                    const labelKey =
                      r === "harassment"
                        ? "chat.reasonHarassment"
                        : r === "wrong_intent"
                        ? "chat.reasonInappropriate"
                        : r === "fake_profile"
                        ? "chat.reasonFake"
                        : "chat.reasonOther";
                    const isSelected = reportReason === r;
                    return (
                      <TouchableOpacity
                        key={r}
                        onPress={() => {
                          setReportReason(r);
                          setReportError("");
                        }}
                        style={[
                          styles.reasonBtn,
                          {
                            backgroundColor: isSelected ? colors.primary + "18" : colors.secondary,
                            borderColor: isSelected ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.reasonText,
                            { color: isSelected ? colors.primary : colors.foreground },
                          ]}
                        >
                          {t(labelKey)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {reportError ? <Text style={{ color: "#EF4444", fontSize: 12 }}>{reportError}</Text> : null}
                <View style={styles.reportModalActions}>
                  <TouchableOpacity
                    style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                    onPress={() => setReportModalOpen(false)}
                  >
                    <Text style={[styles.modalCancelText, { color: colors.mutedForeground }]}>
                      {t("chat.cancel")}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: "#EF4444" }]}
                    onPress={handleSubmitReport}
                    disabled={isSubmittingReport || !reportReason}
                  >
                    {isSubmittingReport ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalSubmitText}>{t("chat.report")}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  backBtn: { padding: 4 },
  headerInfo: { flex: 1, gap: 4 },
  headerNameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerName: { fontFamily: "Inter_700Bold", fontSize: 18 },
  voiceHeaderPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  voiceHeaderText: { fontFamily: "Inter_600SemiBold", fontSize: 10 },
  phasePill: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 100,
  },
  subHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 2,
  },
  typingIndicatorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  typingText: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    fontStyle: "italic",
  },
  phaseText: { fontFamily: "Inter_600SemiBold", fontSize: 11 },
  headerActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
  },
  phaseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
  },
  reconnectingBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 4,
    borderBottomWidth: 1,
  },
  reconnectingText: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
  },
  dateDividerRow: {
    alignItems: "center",
    marginVertical: 12,
  },
  dateDividerPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dateDividerText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
  },
  messageRow: {},
  bubble: {
    maxWidth: "78%",
    padding: 12,
    borderRadius: 18,
  },
  bubbleMe: { alignSelf: "flex-end", borderBottomRightRadius: 4 },
  bubbleThem: { alignSelf: "flex-start", borderBottomLeftRadius: 4, borderWidth: 1 },
  bubbleDeleted: {
    opacity: 0.75,
  },
  bubbleText: { fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 22 },
  bubbleTextDeleted: {
    fontStyle: "italic",
    fontSize: 13,
  },
  quotedBubble: {
    borderLeftWidth: 3,
    paddingLeft: 8,
    paddingVertical: 4,
    marginBottom: 6,
    borderRadius: 4,
  },
  quotedSender: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    marginBottom: 2,
  },
  quotedText: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 3,
  },
  metaRowMe: {
    alignSelf: "flex-end",
    marginRight: 4,
  },
  metaRowThem: {
    alignSelf: "flex-start",
    marginLeft: 4,
  },
  timeText: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
  },
  editedIndicator: {
    fontFamily: "Inter_400Regular",
    fontSize: 9,
    fontStyle: "italic",
  },
  statusIconWrap: {
    marginLeft: 2,
  },
  retryBtn: {
    padding: 2,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
    gap: 10,
    transform: [{ scaleY: -1 }],
  },
  emptyText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  newMessagesPill: {
    position: "absolute",
    bottom: 12,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    zIndex: 10,
  },
  newMessagesPillText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  inputBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderLeftWidth: 4,
    borderWidth: 1,
    borderRadius: 10,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  inputBannerTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
  },
  inputBannerSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    marginTop: 1,
  },
  bannerCloseBtn: {
    padding: 4,
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    maxHeight: 120,
    minHeight: 40,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  waitRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14 },
  waitText: { fontFamily: "Inter_400Regular", fontSize: 14, flex: 1 },

  // Action Sheet Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  actionSheetContainer: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  actionSheetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionSheetText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },

  // Report Modal
  reportCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  reportHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reportTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  reportSubtitle: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  reasonList: {
    gap: 8,
  },
  reasonBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  reasonText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
  },
  reportModalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  modalSubmitBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSubmitText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: "#FFFFFF",
  },
  reportSuccessBox: {
    paddingVertical: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  reportSuccessText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
});