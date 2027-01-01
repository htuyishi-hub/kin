import React, { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function InstallExperience() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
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
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
      setShowInstructions(false);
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
  const instructions = isAppleMobile && isSafari
    ? "In Safari, tap Share, choose Add to Home Screen, then tap Add."
    : "Open your browser menu and choose Install app or Add to Home screen. If an install icon appears in the address bar, tap it.";

  async function handleInstall() {
    if (!promptEvent) {
      setShowInstructions(true);
      return;
    }
    const event = promptEvent;
    setPromptEvent(null);
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === "accepted") {
      setInstalled(true);
      setDismissed(true);
    } else {
      setShowInstructions(true);
    }
  }

  return (
    <View style={{ width: "100%", marginTop: 16, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,198,41,0.42)", backgroundColor: "rgba(255,198,41,0.07)", gap: 9 }}>
      <Text style={{ color: "#FFC629", fontSize: 12, fontWeight: "800", letterSpacing: 1.1 }}>GET KINN ON YOUR DEVICE</Text>
      <Text style={{ color: "#F5F1E8", fontSize: 14, lineHeight: 20 }}>Install KINN for a convenient home-screen experience, or continue using it in your browser.</Text>
      <Pressable onPress={() => void handleInstall()} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 24, backgroundColor: "#FFC629", alignItems: "center", justifyContent: "center", paddingHorizontal: 18 }}>
        <Text style={{ color: "#101010", fontSize: 15, fontWeight: "800" }}>Install KINN</Text>
      </Pressable>
      {showInstructions ? <Text accessibilityLiveRegion="polite" style={{ color: "#E3DED2", fontSize: 13, lineHeight: 19 }}>{instructions}</Text> : null}
      <Pressable onPress={() => setDismissed(true)} accessibilityRole="button" style={{ minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 }}>
        <Text style={{ color: "#E3DED2", fontSize: 14, fontWeight: "600" }}>Use browser instead</Text>
      </Pressable>
    </View>
  );
}
