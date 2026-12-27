import React, { useEffect, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function InstallExperience() {
  const [visible, setVisible] = useState(false);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("install") !== "1") return;

    setVisible(true);
    params.delete("install");
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + (query ? `?${query}` : "") + window.location.hash
    );

    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const installed = () => {
      setMessage("KINN has been installed.");
      setVisible(false);
    };
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (Platform.OS !== "web") return null;

  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(userAgent);

  const instructions = isAppleMobile && isSafari
    ? "In Safari, tap Share, then choose Add to Home Screen and tap Add."
    : "Open your browser menu and choose Install app or Add to Home screen. If you see an install icon in the address bar, you can use that too.";

  async function install() {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    setPromptEvent(null);
    if (choice.outcome === "accepted") {
      setMessage("Follow your browser's confirmation to finish installing KINN.");
      setVisible(false);
    } else {
      setMessage("Installation was cancelled. You can install KINN later from your browser menu.");
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.78)", justifyContent: "center", padding: 22 }}>
        <View style={{ backgroundColor: "#171717", borderColor: "rgba(255,198,41,0.45)", borderWidth: 1, borderRadius: 22, padding: 24, gap: 16 }}>
          <Text style={{ color: "#FFC629", fontSize: 12, fontWeight: "700", letterSpacing: 1.5 }}>KINN INSTALL</Text>
          <Text style={{ color: "#FFFFFF", fontSize: 25, fontWeight: "700" }}>Add KINN to your device</Text>
          {promptEvent ? (
            <Text style={{ color: "#D5D5D5", fontSize: 15, lineHeight: 23 }}>Your browser can install KINN. Tap below to continue.</Text>
          ) : (
            <Text style={{ color: "#D5D5D5", fontSize: 15, lineHeight: 23 }}>{instructions}</Text>
          )}
          {promptEvent && (
            <Pressable onPress={() => void install()} style={{ backgroundColor: "#FFC629", borderRadius: 28, padding: 16, alignItems: "center" }}>
              <Text style={{ color: "#101010", fontSize: 16, fontWeight: "700" }}>Install KINN now</Text>
            </Pressable>
          )}
          <Pressable onPress={() => setVisible(false)} style={{ borderColor: "rgba(255,255,255,0.25)", borderWidth: 1, borderRadius: 28, padding: 15, alignItems: "center" }}>
            <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "600" }}>Open KINN in browser</Text>
          </Pressable>
          {message ? <Text style={{ color: "#D5D5D5", fontSize: 13 }}>{message}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}
