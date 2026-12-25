import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "@/contexts/AuthContext";

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : "https://kin-x81d.onrender.com");

type PermissionState = NotificationPermission | "unsupported";

function decodeApplicationServerKey(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function WebPushSetup() {
  const { token } = useAuth();
  const [permission, setPermission] = useState<PermissionState>("default");
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const supported = Platform.OS === "web" &&
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window;

  const syncSubscription = useCallback(async () => {
    if (!token || !supported) return;
    const registration = await navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" });
    await navigator.serviceWorker.ready;
    if (!registration.active) throw new Error("KINN notifications are still starting. Please try again.");

    const keyResponse = await fetch(`${apiBaseUrl}/api/notifications/web-push/public-key`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const keyData = await keyResponse.json().catch(() => ({}));
    if (!keyResponse.ok || typeof keyData.publicKey !== "string") {
      throw new Error(keyData.message || "Browser notifications are not configured on KINN yet.");
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(keyData.publicKey) as BufferSource,
      });
    }
    const serialized = subscription.toJSON();
    if (!subscription.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
      throw new Error("The browser returned an incomplete notification subscription.");
    }

    const response = await fetch(`${apiBaseUrl}/api/notifications/web-push/subscription`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ endpoint: subscription.endpoint, keys: serialized.keys }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "KINN could not register this browser.");
    setConfigured(true);
    setPermission("granted");
    setMessage("This browser is ready to receive KINN notifications.");
  }, [supported, token]);

  useEffect(() => {
    if (!supported) {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission);
    if (Notification.permission === "granted" && token) {
      void syncSubscription().catch((error) => {
        setConfigured(false);
        setMessage(error instanceof Error ? error.message : "Notification setup could not be completed.");
      });
    }
  }, [supported, syncSubscription, token]);

  const enable = async () => {
    if (!supported || !token || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setMessage(result === "denied"
          ? "Notifications are blocked in this browser. Allow them in the site settings, then try again."
          : "Notifications are still off. You can enable them whenever you're ready.");
        return;
      }
      await syncSubscription();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not enable browser notifications.");
    } finally {
      setBusy(false);
    }
  };

  if (!supported || !token) return null;

  return (
    <View style={{ marginHorizontal: 14, marginTop: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#665323", backgroundColor: "#211D12", gap: 8 }}>
      <Text style={{ color: "#F7F5EF", fontWeight: "700", fontSize: 14 }}>
        {configured ? "Browser notifications are enabled" : "Get KINN notifications on this device"}
      </Text>
      <Text style={{ color: "#C8BEA3", fontSize: 12, lineHeight: 18 }}>
        {message || (permission === "denied"
          ? "Your browser is blocking notifications. Allow them in the site settings to continue."
          : "Receive new messages and important activity when KINN is not open. Your browser will ask for permission when you enable this.")}
      </Text>
      {!configured && permission !== "denied" && (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void enable()}
          style={{ alignSelf: "flex-start", backgroundColor: "#FFC629", borderRadius: 22, paddingHorizontal: 18, paddingVertical: 10, opacity: busy ? 0.6 : 1 }}
        >
          {busy
            ? <ActivityIndicator size="small" color="#101010" />
            : <Text style={{ color: "#101010", fontWeight: "700", fontSize: 12 }}>Enable browser notifications</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
}
