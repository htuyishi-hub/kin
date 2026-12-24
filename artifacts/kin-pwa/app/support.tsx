import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import * as FileSystemLegacy from "expo-file-system/legacy";
import * as DocumentPicker from "expo-document-picker";
import {
  ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Platform, StyleSheet,
  Text, TextInput, TouchableOpacity, View, Alert, Linking,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import { KLogo } from "@/components/KLogo";
import { usePreventScreenCapture } from "expo-screen-capture";
import {
  encryptSupportMessage, decryptSupportMessage, getSupportDeviceIdentity,
  getOrCreateSupportConversationKey, wrapSupportConversationKey,
  SUPPORT_ENVELOPE_ALGORITHM, SUPPORT_MESSAGE_ALGORITHM, encryptSupportAttachment, decryptSupportAttachment, encodeSupportBase64, decodeSupportBase64,
} from "@/services/supportCryptoService";

const API = process.env.EXPO_PUBLIC_API_URL ?? process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

type AttachmentMeta = { name: string; mimeType: string; size: number; keyEnvelope: string };
type ChatMessage = { id: string; senderRole: "user" | "support"; text: string; createdAt: string; attachment?: AttachmentMeta; mediaUrl?: string | null };
type ApiMessage = { id: string; senderRole: "user" | "support"; ciphertext: string; algorithm: string; createdAt: string; mediaType?: string | null; mediaUrl?: string | null };

export default function SupportScreen() {
  usePreventScreenCapture();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { token, userId } = useAuth();
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendingAttachment, setSendingAttachment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [encryptionReady, setEncryptionReady] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!token) throw new Error("Please sign in again to contact KINN Help.");
    const response = await fetch(`${API}/api${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || `Request failed (${response.status}).`);
    return data;
  }, [token]);

  const prepare = useCallback(async () => {
    const identity = await getSupportDeviceIdentity();
    await request("/support/devices", { method: "POST", body: JSON.stringify({
      ...identity, deviceLabel: Platform.OS === "android" ? "Android phone" : "KINN app",
    }) });
    const conversation = await request("/support/conversation", { method: "POST", body: "{}" });
    setConversationId(conversation.id);
    const devicesResult = await request("/support/devices");
    const supportDevices = (devicesResult.devices || []).filter((d: any) => d.userId !== undefined && d.userId !== null);
    const adminDevices = supportDevices.filter((d: any) => d.userId !== userId && d.keyAlgorithm === "X25519");
    if (adminDevices.length === 0) {
      setEncryptionReady(false);
      throw new Error("KINN support is preparing its secure device. Please retry in a moment.");
    }
    // The API intentionally returns the member's own and allowlisted support devices.
    // The member's device id is excluded; the remaining entries are support recipients.
    const recipients = supportDevices.filter((d: any) => d.userId !== userId && d.keyAlgorithm === "X25519");
    const key = await getOrCreateSupportConversationKey(conversation.id);
    for (const device of recipients) {
      if (!device.userId || !device.deviceId || !device.publicKey) continue;
      const wrappedKey = await wrapSupportConversationKey(key, device.publicKey, conversation.id, device.deviceId);
      await request("/support/key-envelopes", { method: "POST", body: JSON.stringify({
        recipientUserId: device.userId, recipientDeviceId: device.deviceId,
        wrappedKey, wrappingAlgorithm: SUPPORT_ENVELOPE_ALGORITHM, keyVersion: 1,
      }) });
    }
    setEncryptionReady(true);
    return { id: conversation.id, key };
  }, [request, userId]);

  const refresh = useCallback(async (cid: string) => {
    const result = await request("/support/messages");
    const key = await getOrCreateSupportConversationKey(cid);
    const readable: ChatMessage[] = [];
    for (const message of (result.messages || []) as ApiMessage[]) {
      try {
        const plain = await decryptSupportMessage(message.ciphertext, key);
        let attachment: AttachmentMeta | undefined;
        let text = plain;
        if (message.mediaType && ["image", "file", "document"].includes(message.mediaType)) {
          try { const parsed = JSON.parse(plain); if (parsed?.kind === "attachment" && typeof parsed.keyEnvelope === "string") { attachment = parsed; text = ""; } } catch {}
        }
        readable.push({ id: message.id, senderRole: message.senderRole, text, createdAt: message.createdAt, attachment, mediaUrl: message.mediaUrl });
      } catch {
        readable.push({ id: message.id, senderRole: message.senderRole, text: "This message needs secure key setup on this device.", createdAt: message.createdAt });
      }
    }
    setMessages(readable);
    setError(null);
  }, [request]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const ready = await prepare();
        if (active) await refresh(ready.id);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "KINN Help could not be opened.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [prepare, refresh]);

  const ensureConversationReady = async () => {
    if (conversationId && encryptionReady) return conversationId;
    setError("Secure support setup needs to be completed. Retrying now…");
    const ready = await prepare();
    await refresh(ready.id);
    return ready.id;
  };

  const sendAttachment = async () => {
    if (sendingAttachment || sending) return;
    setSendingAttachment(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      const asset = picked.assets[0];
      if (asset.size && asset.size > 10 * 1024 * 1024) {
        throw new Error("Choose a file smaller than 10 MB.");
      }

      const activeConversationId = await ensureConversationReady();
      const key = await getOrCreateSupportConversationKey(activeConversationId);
      const webFile = (asset as DocumentPicker.DocumentPickerAsset & { file?: File }).file;
      let plainBytes: Uint8Array;
      if (Platform.OS === "web") {
        if (!webFile) throw new Error("This browser could not read the selected file. Please choose another file.");
        plainBytes = new Uint8Array(await webFile.arrayBuffer());
      } else {
        const base64 = await FileSystemLegacy.readAsStringAsync(asset.uri, {
          encoding: FileSystemLegacy.EncodingType.Base64,
        });
        plainBytes = decodeSupportBase64(base64);
      }
      if (!plainBytes.length || plainBytes.length > 10 * 1024 * 1024) {
        throw new Error("The selected file is empty or too large.");
      }

      const encrypted = await encryptSupportAttachment(plainBytes, key);
      const target = await request("/support/attachments/upload-url", { method: "POST", body: "{}" });
      const encryptedBuffer = encrypted.ciphertext.buffer.slice(
        encrypted.ciphertext.byteOffset,
        encrypted.ciphertext.byteOffset + encrypted.ciphertext.byteLength,
      ) as ArrayBuffer;
      const upload = await fetch(target.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream", "x-upsert": "false" },
        body: encryptedBuffer,
      });
      if (!upload.ok) throw new Error("Encrypted file upload failed.");

      const metadata = {
        kind: "attachment",
        name: asset.name || `file-${Date.now()}`,
        mimeType: asset.mimeType || "application/octet-stream",
        size: plainBytes.length,
        keyEnvelope: encrypted.keyEnvelope,
      };
      const ciphertext = await encryptSupportMessage(JSON.stringify(metadata), key);
      const clientMessageId = `pwa-file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await request("/support/messages", {
        method: "POST",
        body: JSON.stringify({
          ciphertext,
          algorithm: SUPPORT_MESSAGE_ALGORITHM,
          mediaType: asset.mimeType?.startsWith("image/") ? "image" : "file",
          mediaUrl: target.path,
          clientMessageId,
        }),
      });
      setMessages((current) => [...current, {
        id: result.message?.id || clientMessageId,
        senderRole: "user",
        text: "",
        createdAt: new Date().toISOString(),
        attachment: metadata,
        mediaUrl: target.path,
      }]);
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      void refresh(activeConversationId).catch(() => {});
    } catch (e) {
      Alert.alert("KINN Help", e instanceof Error ? e.message : "The attachment could not be sent.");
    } finally {
      setSendingAttachment(false);
    }
  };

const openAttachment = async (message: ChatMessage) => {
  if (!conversationId || !message.mediaUrl || !message.attachment) return;
  try {
    const key = await getOrCreateSupportConversationKey(conversationId);
    const signed = await request(`/support/attachments/url?path=${encodeURIComponent(message.mediaUrl)}`);
    const response = await fetch(signed.url);
    if (!response.ok) throw new Error("The encrypted attachment could not be downloaded.");
    const plain = await decryptSupportAttachment(new Uint8Array(await response.arrayBuffer()), message.attachment.keyEnvelope, key);
    const safeName = message.attachment.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100) || "kinn-support-file";
    if (Platform.OS === "web") {
      const objectUrl = URL.createObjectURL(new Blob([plain], { type: message.attachment.mimeType || "application/octet-stream" }));
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = safeName;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      return;
    }
    const localUri = `${FileSystemLegacy.cacheDirectory}${Date.now()}-${safeName}`;
    await FileSystemLegacy.writeAsStringAsync(localUri, encodeSupportBase64(plain), { encoding: FileSystemLegacy.EncodingType.Base64 });
    const contentUri = Platform.OS === "android" ? await FileSystemLegacy.getContentUriAsync(localUri) : localUri;
    await Linking.openURL(contentUri);
  } catch (e) { Alert.alert("KINN Help", e instanceof Error ? e.message : "Could not open this attachment."); }
};



  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!conversationId) return;
    const timer = setInterval(() => { void refresh(conversationId).catch(() => {}); }, 7000);
    return () => clearInterval(timer);
  }, [conversationId, refresh]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending || sendingAttachment) return;
    setSending(true);
    try {
      const activeConversationId = await ensureConversationReady();
      const key = await getOrCreateSupportConversationKey(activeConversationId);
      const ciphertext = await encryptSupportMessage(text, key);
      const clientMessageId = `android-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const result = await request("/support/messages", { method: "POST", body: JSON.stringify({
        ciphertext, algorithm: SUPPORT_MESSAGE_ALGORITHM, clientMessageId,
      }) });
      const sentAt = new Date().toISOString();
      setMessages((current) => [...current, {
        id: result.message?.id || clientMessageId, senderRole: "user", text, createdAt: sentAt,
      }]);
      setDraft("");
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      // A successful POST is a successful send; a subsequent refresh failure
      // must not make the composer look as though the message was rejected.
      void refresh(activeConversationId).catch(() => {});
    } catch (e) {
      Alert.alert("KINN Help", e instanceof Error ? e.message : "Message could not be sent.");
    } finally { setSending(false); }
  };

  return (
    <KeyboardAvoidingView style={[styles.root, { backgroundColor: colors.background }]} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={0}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to chats">
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <View style={styles.logo}><KLogo size={34} color="#FFC629" /></View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.foreground }]}>KINN</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Official support</Text>
        </View>
        <View style={styles.secure}><Feather name="lock" size={13} color="#FFC629" /><Text style={styles.secureText}>Private</Text></View>
      </View>
      {loading ? <View style={styles.center}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.mutedForeground, marginTop: 12 }}>Preparing secure support chat…</Text></View> : error && !conversationId ? <View style={styles.center}><Feather name="alert-circle" size={30} color={colors.mutedForeground} /><Text style={[styles.error, { color: colors.foreground }]}>{error}</Text><TouchableOpacity onPress={() => router.back()}><Text style={{ color: colors.primary }}>Back to Chats</Text></TouchableOpacity></View> : <>
        <View style={styles.notice}><Feather name="shield" size={15} color="#FFC629" /><Text style={{ color: colors.mutedForeground, fontSize: 11, flex: 1 }}>Tell us what happened. Our support team will reply here.</Text></View>
        <FlatList ref={listRef} data={messages} keyExtractor={m => m.id} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} contentContainerStyle={{ padding: 16, flexGrow: 1, gap: 10 }} onContentSizeChange={() => { if (keyboardVisible) listRef.current?.scrollToEnd({ animated: true }); }} onLayout={() => { if (keyboardVisible) listRef.current?.scrollToEnd({ animated: false }); }} ListEmptyComponent={<View style={styles.welcome}><View style={styles.bigLogo}><KLogo size={54} color="#FFC629" /></View><Text style={[styles.welcomeTitle, { color: colors.foreground }]}>How can we help?</Text><Text style={{ color: colors.mutedForeground, textAlign: "center", lineHeight: 20 }}>Send us a message about a problem, question, or idea. KINN support will respond in this chat.</Text></View>} renderItem={({ item }) => {
          const mine = item.senderRole === "user";
          return <View style={[styles.bubble, { alignSelf: mine ? "flex-end" : "flex-start", backgroundColor: mine ? colors.primary : colors.card, borderColor: mine ? colors.primary : colors.border }]}>
            {item.attachment ? <TouchableOpacity onPress={() => void openAttachment(item)} style={{ flexDirection: "row", alignItems: "center", gap: 9, minWidth: 190 }}>
              <Feather name="lock" size={18} color={mine ? colors.primaryForeground : colors.primary} />
              <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: mine ? colors.primaryForeground : colors.foreground, fontSize: 12, fontWeight: "700" }}>{item.attachment.name}</Text><Text style={{ color: mine ? colors.primaryForeground : colors.mutedForeground, fontSize: 10, marginTop: 2 }}>Encrypted attachment · Tap to open</Text></View>
              <Feather name="download" size={14} color={mine ? colors.primaryForeground : colors.primary} />
            </TouchableOpacity> : <Text style={{ color: mine ? colors.primaryForeground : colors.foreground, fontSize: 14, lineHeight: 20 }}>{item.text}</Text>}
            <Text style={{ color: mine ? colors.primaryForeground : colors.mutedForeground, fontSize: 9, marginTop: 5, opacity: 0.75 }}>{new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
          </View>;
        }} />
        {error ? <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 6 }}><Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{error}</Text><TouchableOpacity onPress={() => void (async () => { try { setError(null); const ready = await prepare(); await refresh(ready.id); } catch (e) { setError(e instanceof Error ? e.message : "Secure setup could not be completed."); } })()}><Text style={{ color: colors.primary, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>Retry secure setup</Text></TouchableOpacity></View> : null}
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12), borderTopColor: colors.border, backgroundColor: colors.background }]}>
          <TouchableOpacity onPress={() => void sendAttachment()} disabled={sendingAttachment || sending} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, opacity: sendingAttachment ? 0.5 : 1 }} accessibilityRole="button" accessibilityLabel="Attach an encrypted file">
            {sendingAttachment ? <ActivityIndicator size="small" color={colors.primary} /> : <Feather name="paperclip" size={18} color={colors.primary} />}
          </TouchableOpacity>
          <TextInput value={draft} onChangeText={setDraft} onFocus={() => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 250)} placeholder="Write a message…" placeholderTextColor={colors.mutedForeground} multiline maxLength={4000} style={[styles.input, { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border }]} />
          <TouchableOpacity onPress={() => void send()} disabled={!draft.trim() || sending || sendingAttachment} style={[styles.send, { backgroundColor: colors.primary, opacity: !draft.trim() || sending || sendingAttachment ? 0.5 : 1 }]} accessibilityRole="button" accessibilityLabel="Send support message">
            {sending ? <ActivityIndicator size="small" color={colors.primaryForeground} /> : <Feather name="send" size={18} color={colors.primaryForeground} />}
          </TouchableOpacity>
        </View>
      </>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 34, height: 42, justifyContent: "center" },
  logo: { width: 42, height: 42, borderRadius: 12, backgroundColor: "#101010", alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, fontFamily: "Inter_700Bold" },
  secure: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(255,198,41,0.10)", paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20 },
  secureText: { color: "#FFC629", fontSize: 11, fontFamily: "Inter_600SemiBold" },
  notice: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  error: { textAlign: "center", marginVertical: 16, lineHeight: 21 },
  welcome: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 28, gap: 12, minHeight: 300 },
  bigLogo: { width: 82, height: 82, borderRadius: 24, backgroundColor: "#101010", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  welcomeTitle: { fontSize: 22, fontFamily: "Inter_700Bold" },
  bubble: { maxWidth: "82%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 17, borderWidth: 1 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 9, paddingHorizontal: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderRadius: 22, paddingHorizontal: 15, paddingVertical: 10, fontSize: 14 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
