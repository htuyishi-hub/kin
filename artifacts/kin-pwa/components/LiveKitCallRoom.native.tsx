import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  registerGlobals,
  useTracks,
} from "@livekit/react-native";
import { Track } from "livekit-client";
import { Feather } from "@expo/vector-icons";
import { Colors } from "@/constants/colors";

registerGlobals();

function NativeCallTiles({ callType }: { callType: "audio" | "video" }) {
  const tracks = useTracks([Track.Source.Camera, Track.Source.Microphone]);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(callType === "video");
  const localParticipant = tracks.find((track) => isTrackReference(track) && track.participant.isLocal)?.participant as any;
  const hasRemoteParticipant = tracks.some((track) => isTrackReference(track) && !track.participant.isLocal);
  if (callType === "audio") {
    return (
      <View style={styles.audioStage}>
        <View style={styles.avatar}><Text style={styles.avatarText}>KINN</Text></View>
        <Text style={styles.stageTitle}>Voice call</Text>
        <Text style={styles.stageSubtitle}>{hasRemoteParticipant ? "Your private conversation is live" : "Ringing · waiting for your match…"}</Text>
        <TouchableOpacity style={styles.mediaButton} onPress={async () => { const next = !micEnabled; await localParticipant?.setMicrophoneEnabled(next); setMicEnabled(next); }}>
          <Feather name={micEnabled ? "mic" : "mic-off"} size={16} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    );
  }
  const available = tracks.filter((track) => isTrackReference(track) && track.source === Track.Source.Camera);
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
      <View style={styles.mediaControls}>
        <TouchableOpacity style={styles.mediaButton} onPress={async () => { const next = !micEnabled; await localParticipant?.setMicrophoneEnabled(next); setMicEnabled(next); }}>
          <Feather name={micEnabled ? "mic" : "mic-off"} size={16} color="#FFFFFF" />
        </TouchableOpacity>
        {callType === "video" && (
          <TouchableOpacity style={styles.mediaButton} onPress={async () => { const next = !cameraEnabled; await localParticipant?.setCameraEnabled(next); setCameraEnabled(next); }}>
            <Feather name={cameraEnabled ? "video" : "video-off"} size={16} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

export function LiveKitCallRoom({ serverUrl, token, callType }: { serverUrl: string; token: string; callType: "audio" | "video" }) {
  const [audioReady, setAudioReady] = useState(false);
  useEffect(() => {
    let active = true;
    void AudioSession.startAudioSession().then(() => { if (active) setAudioReady(true); });
    return () => {
      active = false;
      void AudioSession.stopAudioSession();
    };
  }, []);
  if (!audioReady) return <View style={styles.waiting}><Text style={styles.waitingTitle}>Preparing audio…</Text></View>;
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
  mediaControls: { position: "absolute", bottom: 14, left: 14, flexDirection: "row", gap: 10 },
  mediaButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.72)", alignItems: "center", justifyContent: "center" },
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
