import React, { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteTrack, type LocalTrack } from "livekit-client";

export function LiveKitCallRoom({ serverUrl, token, callType }: { serverUrl: string; token: string; callType: "audio" | "video" }) {
  const roomRef = useRef<Room | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const [connected, setConnected] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    const attach = (track: RemoteTrack | LocalTrack, element: HTMLVideoElement | null) => {
      if (track.kind === Track.Kind.Video && element) track.attach(element);
    };
    const onSubscribed = (track: RemoteTrack) => attach(track, remoteVideoRef.current);
    const onParticipantConnected = () => setRemoteConnected(true);
    const onParticipantDisconnected = () => setRemoteConnected(room.remoteParticipants.size > 1);
    const onPublished = (publication: any) => {
      if (publication.track && publication.source === Track.Source.Camera) attach(publication.track as LocalTrack, localVideoRef.current);
    };
    room.on(RoomEvent.TrackSubscribed, onSubscribed);
    room.on(RoomEvent.ParticipantConnected, onParticipantConnected);
    room.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
    room.on(RoomEvent.LocalTrackPublished, onPublished);
    room.connect(serverUrl, token).then(async () => {
      if (callType === "video") await room.localParticipant.setCameraEnabled(true);
      else await room.localParticipant.setMicrophoneEnabled(true);
      const localCamera = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (localCamera) attach(localCamera as LocalTrack, localVideoRef.current);
      setConnected(true);
      setRemoteConnected(room.remoteParticipants.size > 0);
    }).catch((e) => setError(e instanceof Error ? e.message : "Could not connect to the call."));
    return () => {
      room.removeAllListeners();
      void room.disconnect();
      roomRef.current = null;
    };
  }, [callType, serverUrl, token]);

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden rounded-3xl bg-[#0A1118]">
      {callType === "video" ? (
        <>
          <video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 h-full w-full object-cover" />
          <video ref={localVideoRef} autoPlay playsInline muted className="absolute bottom-4 right-4 w-28 aspect-[3/4] rounded-2xl border border-white/30 bg-[#17212B] object-cover" />
          {(!connected || !remoteConnected) && !error && <div className="absolute inset-0 flex items-center justify-center text-sm text-white">{connected ? "Ringing · Waiting for your match…" : "Connecting to KINN…"}</div>}
          {error && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-rose-300">{error}</div>}
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
          <div className="h-28 w-28 rounded-full border-2 border-[#FFC629] bg-[#1D2732] flex items-center justify-center text-2xl font-bold text-[#FFC629]">KINN</div>
          <p className="text-sm font-semibold text-white">{error || (remoteConnected ? "Voice call connected" : connected ? "Ringing · Waiting for your match…" : "Connecting to KINN…")}</p>
        </div>
      )}
    </div>
  );
}
