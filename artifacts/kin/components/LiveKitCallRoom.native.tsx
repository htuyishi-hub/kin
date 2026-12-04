import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  registerGlobals,
  useTracks,
} from "@livekit/react-native";
import { Track } from "livekit-client";
import { Colors } from "@/constants/colors";

registerGlobals();

function NativeCallTiles({ callType }: { callType: "audio" | "video" }) {
  const tracks = useTracks([Track.Source.Camera]);
  if (callType === "audio") {
    return (
      <View style={styles.audioStage}>
        <View style={styles.avatar}><Text style={styles.avatarText}>KINN</Text></View>
        <Text style={styles.stageTitle}>Voice call</Text>
        <Text style={styles.stageSubtitle}>Your private conversation is live</Text>
      </View>
    );
  }
  const available = tracks.filter(isTrackReference);
  return (
    <View style={styles.videoStage}>
      {available.length ? available.map((trackRef) => (
        <VideoTrack key={trackRef.participant.sid} trackRef={trackRef} style={styles.videoTile} />
      )) : (
        <View style={styles.waiting}>
          <Text style={styles.waitingTitle}>Waiting for your match</Text>
          <Text style={styles.waitingSubtitle}>Your video will appear here when the camera connects</Text>
        </View>
      )}
    </View>
  );
}

export function LiveKitCallRoom({ serverUrl, token, callType }: { serverUrl: string; token: string; callType: "audio" | "video" }) {
  useEffect(() => {
    void AudioSession.startAudioSession();
    return () => { void AudioSession.stopAudioSession(); };
  }, []);
  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      audio
      video={callType === "video"}
      options={{ adaptiveStream: { pixelDensity: "screen" } }}
    >
      <NativeCallTiles callType={callType} />
    </LiveKitRoom>
  );
}

const styles = StyleSheet.create({
  videoStage: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 8 },
  videoTile: { flex: 1, minWidth: "46%", height: "100%", borderRadius: 18, overflow: "hidden", backgroundColor: "#111820" },
  waiting: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, gap: 8 },
  waitingTitle: { color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 18, textAlign: "center" },
  waitingSubtitle: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 12, textAlign: "center" },
  audioStage: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#101820" },
  avatar: { width: 116, height: 116, borderRadius: 58, backgroundColor: Colors.inkRaised, borderWidth: 2, borderColor: Colors.trust, alignItems: "center", justifyContent: "center" },
  avatarText: { color: Colors.trust, fontFamily: "Fraunces_700Bold", fontSize: 25 },
  stageTitle: { color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 20 },
  stageSubtitle: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 12 },
});
