import React, { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function InstallExperience() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    const capturePrompt = (event: Event) => {
      // Keep the browser's real install prompt for the explicit user gesture below.
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
      setDismissed(true);
    };

    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (Platform.OS !== "web" || installed || dismissed) return null;

  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(userAgent);

  async function handleInstall() {
    if (!promptEvent) return;
    const event = promptEvent;
    setPromptEvent(null);
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === "accepted") {
      setInstalled(true);
      setDismissed(true);
    }
  }

  // Chromium exposes this event only after it has decided the PWA is installable.
  // Do not show a pretend install card when the browser has not offered installation.
  if (promptEvent) {
    return (
      <View style={{ width: "100%", marginTop: 16, gap: 8 }}>
        <Pressable onPress={() => void handleInstall()} accessibilityRole="button" style={{ minHeight: 48, borderRadius: 24, backgroundColor: "#FFC629", alignItems: "center", justifyContent: "center", paddingHorizontal: 18 }}>
          <Text style={{ color: "#101010", fontSize: 15, fontWeight: "800" }}>Install KINN</Text>
        </Pressable>
        <Pressable onPress={() => setDismissed(true)} accessibilityRole="button" style={{ minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 }}>
          <Text style={{ color: "#E3DED2", fontSize: 14, fontWeight: "600" }}>Use browser instead</Text>
        </Pressable>
      </View>
    );
  }

  // iOS Safari has no beforeinstallprompt API; explain its native browser flow only.
  if (isAppleMobile && isSafari) {
    return (
      <View style={{ width: "100%", marginTop: 16, gap: 8 }}>
        <Text style={{ color: "#E3DED2", fontSize: 13, lineHeight: 19 }}>To install KINN, tap Share in Safari, choose Add to Home Screen, then tap Add.</Text>
        <Pressable onPress={() => setDismissed(true)} accessibilityRole="button" style={{ minHeight: 40, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#E3DED2", fontSize: 14, fontWeight: "600" }}>Use browser instead</Text>
        </Pressable>
      </View>
    );
  }

  // Other browsers expose their own install affordance in the browser menu/address bar.
  return null;
}
