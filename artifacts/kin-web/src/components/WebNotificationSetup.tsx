import React, { useCallback, useEffect, useState } from "react";

type BrowserNotificationState = {
  permission: NotificationPermission | "unsupported";
  subscription: PushSubscription | null;
};

function readVapidSubscription(registration: ServiceWorkerRegistration) {
  return registration.pushManager.getSubscription();
}

/**
 * Re-check browser permission and the existing Push API subscription whenever
 * the signed-in web app mounts. Permission is requested only after a clear
 * user gesture; browsers remember the decision between visits.
 */
export function WebNotificationSetup() {
  const [state, setState] = useState<BrowserNotificationState>({
    permission: "default",
    subscription: null,
  });
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const inspectBrowserState = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
      setState({ permission: "unsupported", subscription: null });
      return;
    }

    const permission = Notification.permission;
    let subscription: PushSubscription | null = null;
    if (permission === "granted") {
      try {
        const registration = await navigator.serviceWorker.ready;
        subscription = await readVapidSubscription(registration);
      } catch {
        // Keep permission state even if the worker is temporarily unavailable.
      }
    }
    setState({ permission, subscription });
  }, []);

  useEffect(() => {
    void inspectBrowserState();

    // Re-check when a user returns to the tab; permission can be changed in
    // browser settings while KINN is in the background.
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
    } catch {
      setMessage("We couldn't check notification access. Please try again in your browser settings.");
    } finally {
      setRequesting(false);
    }
  };

  if (state.permission === "unsupported" || state.permission === "granted") {
    return null;
  }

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
