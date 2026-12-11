import React, { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type BrowserNotificationState = {
  permission: NotificationPermission | "unsupported";
  subscription: PushSubscription | null;
};

function decodeApplicationServerKey(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

/**
 * Re-check browser permission and synchronize the Push API subscription
 * whenever the signed-in web app mounts. Permission is requested only after
 * a clear user gesture; browsers remember the decision between visits.
 */
export function WebNotificationSetup() {
  const [state, setState] = useState<BrowserNotificationState>({
    permission: "default",
    subscription: null,
  });
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const syncSubscription = useCallback(async (registration: ServiceWorkerRegistration) => {
    const keyResponse = await apiFetch("/api/notifications/web-push/public-key");
    if (!keyResponse.ok) {
      throw new Error("Browser push is not configured on the server yet.");
    }
    const { publicKey } = await keyResponse.json() as { publicKey?: string };
    if (!publicKey) throw new Error("The browser push public key is missing.");

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(publicKey) as BufferSource,
      });
    }

    const serialized = subscription.toJSON();
    if (!subscription.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
      throw new Error("The browser returned an incomplete push subscription.");
    }
    const response = await apiFetch("/api/notifications/web-push/subscription", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: subscription.endpoint,
        keys: serialized.keys,
      }),
    });
    if (!response.ok) {
      throw new Error("KINN couldn't save this browser's notification subscription.");
    }
    setState({ permission: "granted", subscription });
  }, []);

  const inspectBrowserState = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
      setState({ permission: "unsupported", subscription: null });
      return;
    }

    const permission = Notification.permission;
    let subscription: PushSubscription | null = null;
    if (permission !== "granted") {
      // If the user revoked permission in browser settings, remove the stale
      // server association and local subscription for this signed-in account.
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
        // Permission state remains authoritative even if cleanup must retry.
      }
    }
    if (permission === "granted") {
      try {
        const registration = await navigator.serviceWorker.ready;
        subscription = await registration.pushManager.getSubscription();
        setState({ permission, subscription });
        // Permission is already remembered by the browser. Refresh or create
        // the subscription on every visit without showing another permission prompt.
        await syncSubscription(registration);
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Notification setup couldn't be completed.");
      }
    }
    setState({ permission, subscription });
  }, [syncSubscription]);

  useEffect(() => {
    void inspectBrowserState();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") void inspectBrowserState();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", inspectBrowserState);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", inspectBrowserState);
    };
  }, [inspectBrowserState]);

  const requestPermission = async () => {
    if (!("Notification" in window)) return;
    setRequesting(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      setState((previous) => ({ ...previous, permission }));
      if (permission === "granted") {
        await inspectBrowserState();
        setMessage("Notifications are allowed on this browser.");
      } else if (permission === "denied") {
        setMessage("Notifications are blocked. Enable them in your browser's site settings for KINN.");
      } else {
        setMessage("Notifications are still turned off. You can enable them whenever you're ready.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't check notification access.");
    } finally {
      setRequesting(false);
    }
  };

  if (state.permission === "unsupported") return null;
  if (state.permission === "granted" && !message) return null;

  return (
    <section
      role="status"
      aria-live="polite"
      className="mx-3 mt-3 rounded-2xl border border-[#5A4A20] bg-[#211D12] px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#F7F5EF]">
          {state.permission === "denied" ? "Turn on KINN notifications" : "Stay connected on KINN"}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#C8BEA3]">
          {message ?? (state.permission === "denied"
            ? "Your browser is blocking notifications. Open this site's settings and allow notifications."
            : "Allow notifications so you can see new messages and important activity, even when KINN isn't open.")}
        </p>
      </div>
      {state.permission === "default" && (
        <button
          type="button"
          onClick={() => void requestPermission()}
          disabled={requesting}
          className="shrink-0 rounded-full bg-[#FFC629] px-4 py-2 text-xs font-bold text-[#101010] disabled:opacity-60"
        >
          {requesting ? "Checking…" : "Enable notifications"}
        </button>
      )}
    </section>
  );
}
