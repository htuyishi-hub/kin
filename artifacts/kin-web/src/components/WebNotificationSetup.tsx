import React, { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type BrowserNotificationState = {
  permission: NotificationPermission | "unsupported";
  subscription: PushSubscription | null;
};

function getInitialPermission(): BrowserNotificationState["permission"] {
  if (typeof window === "undefined" || !("Notification" in window) ||
      !("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  return Notification.permission;
}

function decodeApplicationServerKey(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

/** Keeps Chrome permission and the signed-in user's server-side subscription in sync. */
export function WebNotificationSetup() {
  const [state, setState] = useState<BrowserNotificationState>(() => ({
    permission: getInitialPermission(),
    subscription: null,
  }));
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const getRegistration = useCallback(async () => {
    const basePath = import.meta.env.BASE_URL || "/";
    await navigator.serviceWorker.register(`${basePath}sw.js`, { scope: basePath });
    return navigator.serviceWorker.ready;
  }, []);

  const syncSubscription = useCallback(async (registration: ServiceWorkerRegistration) => {
    if (!registration.active) throw new Error("KINN's notification service is still starting. Please try again.");

    const keyResponse = await apiFetch("/api/notifications/web-push/public-key");
    if (!keyResponse.ok) {
      const detail = await keyResponse.json().catch(() => ({}));
      throw new Error(detail.message || "KINN's browser notification service is not configured.");
    }
    const { publicKey } = await keyResponse.json() as { publicKey?: string };
    if (!publicKey) throw new Error("KINN's browser notification key is missing.");

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(publicKey) as BufferSource,
      });
    }

    const serialized = subscription.toJSON();
    if (!subscription.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
      throw new Error("Chrome returned an incomplete notification subscription.");
    }
    const response = await apiFetch("/api/notifications/web-push/subscription", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint, keys: serialized.keys }),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.message || "KINN couldn't register this browser for notifications.");
    }

    setState({ permission: "granted", subscription });
    setMessage(null);
  }, []);

  const inspectBrowserState = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window) ||
        !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setState({ permission: "unsupported", subscription: null });
      return;
    }

    const permission = Notification.permission;
    if (permission === "granted") {
      try {
        const registration = await getRegistration();
        const subscription = await registration.pushManager.getSubscription();
        setState({ permission, subscription });
        // A granted permission is persistent; refresh the server registration on
        // every app visit/focus without prompting again.
        await syncSubscription(registration);
      } catch (error) {
        setState({ permission, subscription: null });
        setMessage(error instanceof Error ? error.message : "Notification setup couldn't be completed.");
      }
      return;
    }

    if (permission === "denied") {
      // Remove stale registrations after permission is revoked in Chrome settings.
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const staleSubscription = await registration?.pushManager.getSubscription();
        if (staleSubscription) {
          await apiFetch("/api/notifications/web-push/subscription", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: staleSubscription.endpoint }),
          });
          await staleSubscription.unsubscribe();
        }
      } catch {
        // Keep the permission warning visible; cleanup can be retried on next visit.
      }
    }
    setState({ permission, subscription: null });
  }, [getRegistration, syncSubscription]);

  useEffect(() => {
    void inspectBrowserState();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void inspectBrowserState();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleVisibility);
    };
  }, [inspectBrowserState]);

  const enableNotifications = async () => {
    if (!("Notification" in window)) return;
    setRequesting(true);
    setMessage(null);
    try {
      // This call is intentionally inside the click handler: Chrome requires a
      // user gesture before it will show the native permission prompt.
      const permission = await Notification.requestPermission();
      setState((previous) => ({ ...previous, permission }));
      if (permission === "granted") {
        const registration = await getRegistration();
        await syncSubscription(registration);
      } else if (permission === "denied") {
        setMessage("Chrome is blocking notifications for KINN. Tap the site-controls icon beside the address bar, open Site settings, and change Notifications to Allow. Then return to KINN.");
      } else {
        setMessage("Notifications remain off. You can enable them here whenever you're ready.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't finish notification setup. Please try again.");
    } finally {
      setRequesting(false);
    }
  };

  if (state.permission === "unsupported") return null;
  if (state.permission === "granted" && !message) return null;

  const blocked = state.permission === "denied";
  const grantedButNotRegistered = state.permission === "granted";

  return (
    <section
      role="status"
      aria-live="polite"
      className="mx-3 mt-3 rounded-2xl border border-[#5A4A20] bg-[#211D12] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#F7F5EF]">
          {blocked ? "Turn on KINN notifications in Chrome" : grantedButNotRegistered ? "Finish setting up KINN notifications" : "Stay connected on KINN"}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#C8BEA3]">
          {message ?? (blocked
            ? "Chrome is currently blocking notifications. Open the site controls beside the address bar, choose Site settings, and set Notifications to Allow."
            : "Enable notifications to receive new messages and important activity, even when KINN isn't open. Chrome will ask for permission when you tap Enable.")}
        </p>
      </div>
      {!blocked && (
        <button
          type="button"
          onClick={() => void enableNotifications()}
          disabled={requesting}
          className="shrink-0 rounded-full bg-[#FFC629] px-4 py-2 text-xs font-bold text-[#101010] disabled:opacity-60"
        >
          {requesting ? "Setting up…" : grantedButNotRegistered ? "Retry setup" : "Enable notifications"}
        </button>
      )}
    </section>
  );
}
